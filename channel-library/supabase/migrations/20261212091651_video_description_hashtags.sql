alter table public.ms_library_videos add column metadata_checked_at timestamptz;
alter table public.ms_library_videos add column metadata_retry_at timestamptz;
create index ms_library_video_metadata_due_idx on public.ms_library_videos(metadata_checked_at,id) where deleted_at is null;

create function ms_library_private.metadata_candidates(p_shard integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_shard not between 0 and 3 then raise exception 'Invalid shard';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title_original,'language',p.language)),'[]'::jsonb) from (
 select v.id,v.title_original,c.data->>'language' as language from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id
 where v.deleted_at is null and c.deleted_at is null and (v.metadata_retry_at is null or v.metadata_retry_at<=now())
 and (v.metadata_checked_at is null or v.metadata_checked_at<now()-interval '30 days')
 and get_byte(decode(md5(v.id),'hex'),0)%4=p_shard
 order by v.metadata_checked_at nulls first,v.id limit 10000) p);
end;$$;

create function ms_library_private.save_metadata(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb; n integer; total integer:=0; clean jsonb;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>100 then raise exception 'Invalid metadata batch';end if;
 for r in select value from jsonb_array_elements(p_items) loop
  if coalesce(r->>'id','')!~'^[A-Za-z0-9_-]{11}$' or jsonb_typeof(r->'description') is distinct from 'string' or length(r->>'description')>10000
   or jsonb_typeof(r->'hashtags') is distinct from 'array' or jsonb_array_length(r->'hashtags')>5000
   or exists(select 1 from jsonb_array_elements(r->'hashtags') x where jsonb_typeof(x) is distinct from 'string' or length(x#>>'{}') not between 1 and 10000)
  then raise exception 'Invalid description metadata';end if;
  clean:=jsonb_build_object('description',r->'description','hashtags',r->'hashtags');
  update public.ms_library_videos v set data=v.data||clean,metadata_checked_at=now(),metadata_retry_at=null,
   updated_at=case when v.data is distinct from v.data||clean then now() else v.updated_at end
   where v.id=r->>'id' and v.title_original=r->>'title_original' and v.deleted_at is null
    and exists(select 1 from public.ms_library_channels c where c.id=v.channel_id and c.deleted_at is null);
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end;$$;

create function ms_library_private.metadata_errors(p_ids jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(p_ids)<>'array' or jsonb_array_length(p_ids)>100 then raise exception 'Invalid retry batch';end if;
 update public.ms_library_videos set metadata_retry_at=now()+interval '24 hours' where id in(select jsonb_array_elements_text(p_ids));
end;$$;

create function ms_library_private.metadata_report(p_shard integer,p_report jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_shard not between 0 and 3 or length(p_report::text)>5000 then raise exception 'Invalid metadata report';end if;
 update ms_library_private.catalog_clock set last_synced_at=now(),last_report=coalesce(last_report,'{}'::jsonb)||jsonb_build_object('metadata',coalesce(last_report->'metadata','{}'::jsonb)||jsonb_build_object(p_shard::text,p_report)) where id;
end;$$;

create function public.ms_library_metadata_candidates(p_shard integer) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.metadata_candidates(p_shard)$$;
create function public.ms_library_save_metadata(p_items jsonb) returns integer language sql security invoker set search_path='' as $$select ms_library_private.save_metadata(p_items)$$;
create function public.ms_library_metadata_errors(p_ids jsonb) returns void language sql security invoker set search_path='' as $$select ms_library_private.metadata_errors(p_ids)$$;
create function public.ms_library_metadata_report(p_shard integer,p_report jsonb) returns void language sql security invoker set search_path='' as $$select ms_library_private.metadata_report(p_shard,p_report)$$;
revoke all on function ms_library_private.metadata_candidates(integer),ms_library_private.save_metadata(jsonb),ms_library_private.metadata_errors(jsonb),ms_library_private.metadata_report(integer,jsonb),public.ms_library_metadata_candidates(integer),public.ms_library_save_metadata(jsonb),public.ms_library_metadata_errors(jsonb),public.ms_library_metadata_report(integer,jsonb) from public,anon,authenticated;
grant execute on function ms_library_private.metadata_candidates(integer),ms_library_private.save_metadata(jsonb),ms_library_private.metadata_errors(jsonb),ms_library_private.metadata_report(integer,jsonb),public.ms_library_metadata_candidates(integer),public.ms_library_save_metadata(jsonb),public.ms_library_metadata_errors(jsonb),public.ms_library_metadata_report(integer,jsonb) to service_role;

create or replace function ms_library_cache.video_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','title',d->'title','title_ko',d->'title_ko','hashtags',d->'hashtags','channel_id',d->'channel_id','topics',d->'topics','language',d->'language',
 'duration',d->'duration','published_label',d->'published_label','published_at',d->'published_at','views',d->'views','views_label',d->'views_label','thumbnail',d->'thumbnail','format',d->'format','rank',d->'rank'));
$$;

-- Preserve a full description when RSS/channel snippets are refreshed.
create or replace function ms_library_private.daily_upsert(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; c jsonb; clean jsonb; count_changed integer:=0; n integer; previous_title text;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>250 then raise exception 'Invalid batch';end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{11}$' or length(coalesce(item->>'title','')) not between 1 and 500 or coalesce(item->>'format','') not in ('video','short') then raise exception 'Invalid video';end if;
  select data into c from public.ms_library_channels where id=item->>'channel_id' and deleted_at is null;
  if c is null then continue;end if;
  if coalesce(item->>'thumbnail','') !~ '^https://i[.]ytimg[.]com/' then raise exception 'Only YouTube thumbnails are allowed';end if;
  select data->>'title' into previous_title from public.ms_library_videos where id=item->>'id';
  if previous_title~'[가-힣]' and item->>'title'!~'[가-힣]' then
   item:=item||jsonb_build_object('title',previous_title,'language','ko');
  elsif item->>'title'~'[가-힣]' then
   item:=item||jsonb_build_object('language','ko');
  end if;
  clean:=jsonb_strip_nulls(jsonb_build_object('id',item->'id','key','video:'||(item->>'id'),'channel_id',c->'id','channel_name',c->'name','channel_handle',c->'handle','kind',c->'kind',
   'title',item->'title','description',nullif(left(coalesce(item->>'description',''),2000),''),'topics',coalesce(item->'topics',c->'topics'),'language',coalesce(item->'language',c->'language'),
   'format',item->'format','thumbnail',item->'thumbnail','url','https://www.youtube.com/'||case when item->>'format'='short' then 'shorts/' else 'watch?v=' end||(item->>'id'),
   'published_at',item->'published_at','published_label',item->'published_label','views',item->'views','views_label',item->'views_label','duration',item->'duration','rank',c->'rank','source','youtube-rss-daily'));
  if exists(select 1 from public.ms_library_videos where id=item->>'id' and metadata_checked_at is not null) then clean:=clean-'description';end if;
  insert into public.ms_library_videos(id,channel_id,data) values(item->>'id',item->>'channel_id',clean)
   on conflict(id) do update set data=(case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data,updated_at=now(),metadata_checked_at=case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then null else public.ms_library_videos.metadata_checked_at end,metadata_retry_at=case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then null else public.ms_library_videos.metadata_retry_at end
   where public.ms_library_videos.data is distinct from ((case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data);
  get diagnostics n=row_count;count_changed:=count_changed+n;
 end loop;
 return count_changed;
end;
$$;

