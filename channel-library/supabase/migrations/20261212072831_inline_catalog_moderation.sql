alter table public.ms_library_videos add column deleted_at timestamptz;
create index ms_library_videos_deleted_idx on public.ms_library_videos(id) where deleted_at is not null;
alter policy "Visible video catalog" on public.ms_library_videos using
 (is_visible and deleted_at is null and exists(select 1 from public.ms_library_channels c where c.id=channel_id and c.deleted_at is null and c.is_visible));
create function ms_library_private.set_video_deleted(p_id text,p_deleted boolean) returns void
language plpgsql security definer set search_path='' as $$begin
 perform ms_library_private.require_admin();if p_deleted is null then raise exception '삭제 상태가 필요합니다.';end if;
 update public.ms_library_videos set deleted_at=case when p_deleted then now() else null end,updated_at=now() where id=p_id;
 if not found then raise exception '영상을 찾을 수 없습니다.';end if;
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),case when p_deleted then 'delete_video' else 'restore_video' end,p_id);
end;$$;
create function public.ms_library_set_video_deleted(p_id text,p_deleted boolean) returns void language sql security invoker set search_path='' as $$select ms_library_private.set_video_deleted(p_id,p_deleted)$$;
revoke all on function ms_library_private.set_video_deleted(text,boolean),public.ms_library_set_video_deleted(text,boolean) from public,anon;
grant execute on function ms_library_private.set_video_deleted(text,boolean),public.ms_library_set_video_deleted(text,boolean) to authenticated;

create or replace function ms_library_cache.manifest(p_since timestamptz) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',k.revision::text,'server_time',statement_timestamp(),'last_synced_at',k.last_synced_at,
 'video_count',(select count(*) from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.deleted_at is null and v.is_visible and c.is_visible and c.deleted_at is null),
 'changed_count',(select count(*) from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.updated_at>p_since and v.deleted_at is null and v.is_visible and c.is_visible and c.deleted_at is null),
 'changed_channels',(select count(*) from public.ms_library_channels c where c.updated_at>p_since and c.is_visible and c.deleted_at is null),
 'excluded_channels',(select coalesce(jsonb_agg(id),'[]'::jsonb) from public.ms_library_channels where deleted_at is not null or not is_visible),
 'excluded_videos',(select coalesce(jsonb_agg(id),'[]'::jsonb) from public.ms_library_videos where not is_visible or deleted_at is not null)) from ms_library_private.catalog_clock k where id;
$$;

create or replace function public.ms_library_catalog_delta(p_since timestamptz,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('channels',case when coalesce(p_offset,0)=0 then coalesce((select jsonb_agg(ms_library_cache.channel_card(c.data)) from public.ms_library_channels c where c.updated_at>p_since and c.is_visible and c.deleted_at is null),'[]'::jsonb) else '[]'::jsonb end,
 'videos',coalesce((select jsonb_agg(ms_library_cache.video_card(p.data) order by p.id) from (select v.id,v.data from public.ms_library_videos v where v.updated_at>p_since and v.deleted_at is null and v.is_visible and exists(select 1 from public.ms_library_channels c where c.id=v.channel_id and c.is_visible and c.deleted_at is null) order by v.id limit 1000 offset greatest(coalesce(p_offset,0),0)) p),'[]'::jsonb));
$$;

create or replace function ms_library_private.list_media(p_query text,p_status text,p_channel text,p_offset integer,p_short boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select v.id,v.channel_id,v.data,v.is_visible,v.deleted_at,v.updated_at,c.deleted_at as channel_deleted_at,c.is_visible as channel_is_visible
  from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.is_short=p_short
   and (coalesce(p_query,'')='' or v.data->>'title' ilike '%'||left(p_query,200)||'%' or v.data->>'title_ko' ilike '%'||left(p_query,200)||'%' or v.data->>'channel_name' ilike '%'||left(p_query,200)||'%' or v.id ilike '%'||left(p_query,200)||'%')
   and (coalesce(p_channel,'')='' or v.channel_id=p_channel)
   and (p_status='all' or p_status='deleted' and v.deleted_at is not null or p_status='visible' and v.deleted_at is null and v.is_visible and c.deleted_at is null and c.is_visible
    or p_status='hidden' and v.deleted_at is null and (not v.is_visible or c.deleted_at is not null or not c.is_visible))
 ), page as (select * from matches order by updated_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;

create or replace function ms_library_private.translation_candidates(p_limit integer) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title_original)),'[]'::jsonb) from (
 select v.id,v.title_original from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id
 where v.deleted_at is null and c.deleted_at is null and c.data->>'language'='en' and nullif(btrim(v.title_ko),'') is null
 and v.title_original~'[A-Za-z]' and v.title_original!~'[가-힣]' order by v.id limit least(greatest(coalesce(p_limit,20000),1),20000)) p;
$$;
