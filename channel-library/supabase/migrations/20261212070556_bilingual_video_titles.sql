alter table public.ms_library_videos add column title_original text generated always as (data->>'title') stored;
alter table public.ms_library_videos add column title_ko text generated always as (data->>'title_ko') stored;
create index ms_library_videos_translation_pending_idx on public.ms_library_videos(id) where title_ko is null;
create function ms_library_private.translation_candidates(p_limit integer) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title_original)),'[]'::jsonb) from (
 select v.id,v.title_original from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id
 where c.deleted_at is null and c.data->>'language'='en' and nullif(btrim(v.title_ko),'') is null
 and v.title_original~'[A-Za-z]' and v.title_original!~'[가-힣]' order by v.id limit least(greatest(coalesce(p_limit,20000),1),20000)) p;
$$;
create function ms_library_private.save_translations(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb;n integer;total integer:=0;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>250 then raise exception 'Invalid translation batch';end if;
 for r in select value from jsonb_array_elements(p_items) loop
  if coalesce(r->>'id','') !~ '^[A-Za-z0-9_-]{11}$' or length(btrim(coalesce(r->>'title_ko',''))) not between 1 and 1500 then raise exception 'Invalid translated title';end if;
  update public.ms_library_videos set data=jsonb_set(data,'{title_ko}',to_jsonb(r->>'title_ko')),updated_at=now()
   where id=r->>'id' and title_original=r->>'title_original' and title_ko is distinct from r->>'title_ko';
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end;$$;
create function public.ms_library_translation_candidates(p_limit integer default 20000) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.translation_candidates(p_limit)$$;
create function public.ms_library_save_translations(p_items jsonb) returns integer language sql security invoker set search_path='' as $$select ms_library_private.save_translations(p_items)$$;
revoke all on function ms_library_private.translation_candidates(integer),ms_library_private.save_translations(jsonb),public.ms_library_translation_candidates(integer),public.ms_library_save_translations(jsonb) from public,anon,authenticated;
grant execute on function ms_library_private.translation_candidates(integer),ms_library_private.save_translations(jsonb),public.ms_library_translation_candidates(integer),public.ms_library_save_translations(jsonb) to service_role;

create or replace function ms_library_cache.video_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','title',d->'title','title_ko',d->'title_ko','channel_id',d->'channel_id','topics',d->'topics','language',d->'language',
 'duration',d->'duration','published_label',d->'published_label','published_at',d->'published_at','views',d->'views','views_label',d->'views_label','thumbnail',d->'thumbnail','format',d->'format','rank',d->'rank'));
$$;

create or replace function ms_library_private.daily_upsert(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; c jsonb; clean jsonb; count_changed integer:=0; n integer;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>250 then raise exception 'Invalid batch';end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{11}$' or length(coalesce(item->>'title','')) not between 1 and 500 or coalesce(item->>'format','') not in ('video','short') then raise exception 'Invalid video';end if;
  select data into c from public.ms_library_channels where id=item->>'channel_id' and deleted_at is null;
  if c is null then continue;end if;
  if coalesce(item->>'thumbnail','') !~ '^https://i[.]ytimg[.]com/' then raise exception 'Only YouTube thumbnails are allowed';end if;
  clean:=jsonb_strip_nulls(jsonb_build_object('id',item->'id','key','video:'||(item->>'id'),'channel_id',c->'id','channel_name',c->'name','channel_handle',c->'handle','kind',c->'kind',
   'title',item->'title','description',nullif(left(coalesce(item->>'description',''),2000),''),'topics',coalesce(item->'topics',c->'topics'),'language',coalesce(item->'language',c->'language'),
   'format',item->'format','thumbnail',item->'thumbnail','url','https://www.youtube.com/'||case when item->>'format'='short' then 'shorts/' else 'watch?v=' end||(item->>'id'),
   'published_at',item->'published_at','published_label',item->'published_label','views',item->'views','views_label',item->'views_label','duration',item->'duration','rank',c->'rank','source','youtube-rss-daily'));
  insert into public.ms_library_videos(id,channel_id,data) values(item->>'id',item->>'channel_id',clean)
   on conflict(id) do update set data=(case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data,updated_at=now()
   where public.ms_library_videos.data is distinct from ((case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data);
  get diagnostics n=row_count;count_changed:=count_changed+n;
 end loop;
 return count_changed;
end;
$$;

create or replace function ms_library_private.list_media(p_query text,p_status text,p_channel text,p_offset integer,p_short boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select v.id,v.channel_id,v.data,v.is_visible,v.updated_at,c.deleted_at as channel_deleted_at,c.is_visible as channel_is_visible
  from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.is_short=p_short
   and (coalesce(p_query,'')='' or v.data->>'title' ilike '%'||left(p_query,200)||'%' or v.data->>'title_ko' ilike '%'||left(p_query,200)||'%' or v.data->>'channel_name' ilike '%'||left(p_query,200)||'%' or v.id ilike '%'||left(p_query,200)||'%')
   and (coalesce(p_channel,'')='' or v.channel_id=p_channel)
   and (p_status='all' or p_status='visible' and v.is_visible and c.deleted_at is null and c.is_visible
    or p_status='hidden' and (not v.is_visible or c.deleted_at is not null or not c.is_visible))
 ), page as (select * from matches order by updated_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
