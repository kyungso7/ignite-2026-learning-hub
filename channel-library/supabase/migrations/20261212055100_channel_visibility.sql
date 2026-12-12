alter table public.ms_library_channels add column is_visible boolean not null default true;

drop policy "Active channel catalog" on public.ms_library_channels;
create policy "Active channel catalog" on public.ms_library_channels for select to anon,authenticated
 using (deleted_at is null and is_visible);
drop policy "Visible video catalog" on public.ms_library_videos;
create policy "Visible video catalog" on public.ms_library_videos for select to anon,authenticated
 using (is_visible and exists(select 1 from public.ms_library_channels c where c.id=channel_id and c.deleted_at is null and c.is_visible));

create or replace function ms_library_private.list_channels(p_query text,p_status text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select c.id,c.data,c.deleted_at,c.is_visible,c.updated_at,
   (select count(*) from public.ms_library_videos v where v.channel_id=c.id) as video_count
  from public.ms_library_channels c where
   (coalesce(p_query,'')='' or c.data->>'name' ilike '%'||left(p_query,200)||'%' or c.id ilike '%'||left(p_query,200)||'%')
   and (p_status='all' or p_status='deleted' and c.deleted_at is not null or p_status='active' and c.deleted_at is null
    or p_status='visible' and c.deleted_at is null and c.is_visible or p_status='hidden' and c.deleted_at is null and not c.is_visible)
 ), page as (select * from matches order by lower(data->>'name'),id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by lower(data->>'name'),id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create or replace function ms_library_private.list_videos(p_query text,p_status text,p_channel text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select v.id,v.channel_id,v.data,v.is_visible,v.updated_at,c.deleted_at as channel_deleted_at,c.is_visible as channel_is_visible
  from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where
   (coalesce(p_query,'')='' or v.data->>'title' ilike '%'||left(p_query,200)||'%' or v.data->>'channel_name' ilike '%'||left(p_query,200)||'%' or v.id ilike '%'||left(p_query,200)||'%')
   and (coalesce(p_channel,'')='' or v.channel_id=p_channel)
   and (p_status='all' or p_status='visible' and v.is_visible and c.deleted_at is null and c.is_visible
    or p_status='hidden' and (not v.is_visible or c.deleted_at is not null or not c.is_visible))
 ), page as (select * from matches order by updated_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;

create function ms_library_private.set_channel_visible(p_id text,p_visible boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform ms_library_private.require_admin();
 if p_visible is null then raise exception '표시 상태가 필요합니다.'; end if;
 update public.ms_library_channels set is_visible=p_visible,updated_at=now() where id=p_id and deleted_at is null;
 if not found then raise exception '등록된 채널을 찾을 수 없습니다. 삭제된 채널은 먼저 복구해 주세요.'; end if;
 insert into ms_library_private.audit_log(actor_id,action,target_id)
  values(auth.uid(),case when p_visible then 'show_channel' else 'hide_channel' end,p_id);
end;
$$;
create function public.ms_library_set_channel_visible(p_id text,p_visible boolean) returns void
language sql security invoker set search_path='' as $$select ms_library_private.set_channel_visible(p_id,p_visible)$$;
revoke all on function ms_library_private.set_channel_visible(text,boolean),public.ms_library_set_channel_visible(text,boolean) from public,anon,authenticated;
grant execute on function ms_library_private.set_channel_visible(text,boolean),public.ms_library_set_channel_visible(text,boolean) to authenticated;
