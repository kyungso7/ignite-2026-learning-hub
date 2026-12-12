-- Public cache helpers expose only public catalog metadata; privileged sync remains service-only.
create schema ms_library_cache;
revoke all on schema ms_library_cache from public,anon,authenticated;
grant usage on schema ms_library_cache to anon,authenticated,service_role;
grant usage on schema ms_library_private to service_role;
grant select on public.ms_library_channels,public.ms_library_videos to service_role;
create table ms_library_private.catalog_clock(id boolean primary key default true check(id),revision bigint not null default 1,last_synced_at timestamptz,last_report jsonb);
insert into ms_library_private.catalog_clock(id) values(true);
alter table ms_library_private.catalog_clock enable row level security;
revoke all on ms_library_private.catalog_clock from public,anon,authenticated;
create function ms_library_private.bump_catalog_clock() returns trigger language plpgsql security definer set search_path='' as $$begin update ms_library_private.catalog_clock set revision=revision+1;return null;end;$$;
revoke all on function ms_library_private.bump_catalog_clock() from public,anon,authenticated;
create trigger channels_catalog_clock after insert or update or delete on public.ms_library_channels for each statement execute function ms_library_private.bump_catalog_clock();
create trigger videos_catalog_clock after insert or update or delete on public.ms_library_videos for each statement execute function ms_library_private.bump_catalog_clock();

create function ms_library_cache.video_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','title',d->'title','channel_id',d->'channel_id','topics',d->'topics','language',d->'language',
 'duration',d->'duration','published_label',d->'published_label','published_at',d->'published_at','views',d->'views','views_label',d->'views_label','thumbnail',d->'thumbnail','format',d->'format','rank',d->'rank'));
$$;
create function ms_library_cache.channel_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','avatar_url',d->'avatar_url','banner_url',d->'banner_url','name',d->'name','handle',d->'handle','topics',d->'topics','language',d->'language','kind',d->'kind','description',left(d->>'description',240),'rank',d->'rank','subscriber_count',d->'subscriber_count'));
$$;
create function ms_library_cache.manifest(p_since timestamptz) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',k.revision::text,'server_time',statement_timestamp(),'last_synced_at',k.last_synced_at,
 'video_count',(select count(*) from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.is_visible and c.is_visible and c.deleted_at is null),
 'changed_count',(select count(*) from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.updated_at>p_since and v.is_visible and c.is_visible and c.deleted_at is null),
 'changed_channels',(select count(*) from public.ms_library_channels c where c.updated_at>p_since and c.is_visible and c.deleted_at is null),
 'excluded_channels',(select coalesce(jsonb_agg(id),'[]'::jsonb) from public.ms_library_channels where deleted_at is not null or not is_visible),
 'excluded_videos',(select coalesce(jsonb_agg(id),'[]'::jsonb) from public.ms_library_videos where not is_visible)) from ms_library_private.catalog_clock k where id;
$$;
create function public.ms_library_catalog_manifest(p_since timestamptz) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_cache.manifest(p_since)$$;
create function public.ms_library_catalog_delta(p_since timestamptz,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('channels',case when coalesce(p_offset,0)=0 then coalesce((select jsonb_agg(ms_library_cache.channel_card(c.data)) from public.ms_library_channels c where c.updated_at>p_since and c.is_visible and c.deleted_at is null),'[]'::jsonb) else '[]'::jsonb end,
 'videos',coalesce((select jsonb_agg(ms_library_cache.video_card(p.data) order by p.id) from (select v.id,v.data from public.ms_library_videos v where v.updated_at>p_since and v.is_visible and exists(select 1 from public.ms_library_channels c where c.id=v.channel_id and c.is_visible and c.deleted_at is null) order by v.id limit 1000 offset greatest(coalesce(p_offset,0),0)) p),'[]'::jsonb));
$$;
create function public.ms_library_video_detail(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$select jsonb_build_object('description',left(data->>'description',2000)) from public.ms_library_videos where id=p_id$$;
revoke all on function ms_library_cache.video_card(jsonb),ms_library_cache.channel_card(jsonb),ms_library_cache.manifest(timestamptz),public.ms_library_catalog_manifest(timestamptz),public.ms_library_catalog_delta(timestamptz,integer),public.ms_library_video_detail(text) from public;
grant execute on function ms_library_cache.video_card(jsonb),ms_library_cache.channel_card(jsonb),ms_library_cache.manifest(timestamptz),public.ms_library_catalog_manifest(timestamptz),public.ms_library_catalog_delta(timestamptz,integer),public.ms_library_video_detail(text) to anon,authenticated,service_role;

-- These are accessible only to the OIDC-authenticated Edge Function's built-in service role.
create function ms_library_private.daily_channels() returns jsonb language sql stable security definer set search_path='' as $$select coalesce(jsonb_agg(data order by id),'[]'::jsonb) from public.ms_library_channels where deleted_at is null$$;
create function ms_library_private.daily_upsert(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; c jsonb; clean jsonb; count_changed integer:=0; n integer;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>250 then raise exception 'Invalid batch';end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{11}$' or length(coalesce(item->>'title','')) not between 1 and 500 or coalesce(item->>'format','') not in ('video','short') then raise exception 'Invalid video';end if;
  select data into c from public.ms_library_channels where id=item->>'channel_id' and deleted_at is null;
  if c is null then continue;end if;
  if coalesce(item->>'thumbnail','') !~ '^https://i[.]ytimg[.]com/' then raise exception 'Only YouTube thumbnails are allowed';end if;
  clean:=jsonb_strip_nulls(jsonb_build_object('id',item->'id','key','video:'||(item->>'id'),'channel_id',c->'id','channel_name',c->'name','channel_handle',c->'handle','kind',c->'kind',
   'title',item->'title','description',left(coalesce(item->>'description',''),2000),'topics',coalesce(item->'topics',c->'topics'),'language',coalesce(item->'language',c->'language'),
   'format',item->'format','thumbnail',item->'thumbnail','url','https://www.youtube.com/'||case when item->>'format'='short' then 'shorts/' else 'watch?v=' end||(item->>'id'),
   'published_at',item->'published_at','published_label',item->'published_label','views',item->'views','views_label',item->'views_label','duration',item->'duration','rank',c->'rank','source','youtube-rss-daily'));
  insert into public.ms_library_videos(id,channel_id,data) values(item->>'id',item->>'channel_id',clean)
   on conflict(id) do update set data=public.ms_library_videos.data||excluded.data,updated_at=now()
   where public.ms_library_videos.data is distinct from (public.ms_library_videos.data||excluded.data);
  get diagnostics n=row_count;count_changed:=count_changed+n;
 end loop;
 return count_changed;
end;
$$;
create function ms_library_private.daily_channel_id(p_handle text,p_youtube_id text,p_avatar_url text,p_banner_url text) returns void language plpgsql security definer set search_path='' as $$begin
 if coalesce(p_youtube_id,'') !~ '^UC[A-Za-z0-9_-]{22}$' then raise exception 'Invalid channel ID';end if;
 if p_avatar_url is not null and p_avatar_url !~ '^https://(yt3[.]googleusercontent[.]com|yt3[.]ggpht[.]com)/' then raise exception 'Only YouTube avatar URLs are allowed';end if;
 if p_banner_url is not null and p_banner_url !~ '^https://(yt3[.]googleusercontent[.]com|yt3[.]ggpht[.]com)/' then raise exception 'Only YouTube banner URLs are allowed';end if;
 update public.ms_library_channels set data=data||jsonb_strip_nulls(jsonb_build_object('youtube_id',p_youtube_id,'avatar_url',p_avatar_url))||jsonb_build_object('banner_url',p_banner_url),updated_at=now() where id=p_handle and deleted_at is null and data is distinct from data||jsonb_strip_nulls(jsonb_build_object('youtube_id',p_youtube_id,'avatar_url',p_avatar_url))||jsonb_build_object('banner_url',p_banner_url);
end;$$;
create function ms_library_private.daily_report(p_report jsonb) returns void language plpgsql security definer set search_path='' as $$begin
 if pg_column_size(p_report)>100000 then raise exception 'Report too large';end if;
 update ms_library_private.catalog_clock set last_synced_at=now(),last_report=p_report where id;
end;$$;
create function public.ms_library_daily_channels() returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.daily_channels()$$;
create function public.ms_library_daily_upsert(p_items jsonb) returns integer language sql security invoker set search_path='' as $$select ms_library_private.daily_upsert(p_items)$$;
create function public.ms_library_daily_channel_id(p_handle text,p_youtube_id text,p_avatar_url text,p_banner_url text) returns void language sql security invoker set search_path='' as $$select ms_library_private.daily_channel_id(p_handle,p_youtube_id,p_avatar_url,p_banner_url)$$;
create function public.ms_library_daily_report(p_report jsonb) returns void language sql security invoker set search_path='' as $$select ms_library_private.daily_report(p_report)$$;
revoke all on function ms_library_private.daily_channels(),ms_library_private.daily_upsert(jsonb),ms_library_private.daily_channel_id(text,text,text,text),ms_library_private.daily_report(jsonb),public.ms_library_daily_channels(),public.ms_library_daily_upsert(jsonb),public.ms_library_daily_channel_id(text,text,text,text),public.ms_library_daily_report(jsonb) from public,anon,authenticated;
grant execute on function ms_library_private.daily_channels(),ms_library_private.daily_upsert(jsonb),ms_library_private.daily_channel_id(text,text,text,text),ms_library_private.daily_report(jsonb),public.ms_library_daily_channels(),public.ms_library_daily_upsert(jsonb),public.ms_library_daily_channel_id(text,text,text,text),public.ms_library_daily_report(jsonb) to service_role;
