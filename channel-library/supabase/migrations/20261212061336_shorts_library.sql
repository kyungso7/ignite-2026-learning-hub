-- Classification follows the channel Shorts tab, never duration or title guesses.
alter table public.ms_library_videos add column is_short boolean generated always as (coalesce(data->>'format','video')='short') stored;
create index ms_library_videos_format_idx on public.ms_library_videos(is_short,id);
create function ms_library_private.list_media(p_query text,p_status text,p_channel text,p_offset integer,p_short boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select v.id,v.channel_id,v.data,v.is_visible,v.updated_at,c.deleted_at as channel_deleted_at,c.is_visible as channel_is_visible
  from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.is_short=p_short
   and (coalesce(p_query,'')='' or v.data->>'title' ilike '%'||left(p_query,200)||'%' or v.data->>'channel_name' ilike '%'||left(p_query,200)||'%' or v.id ilike '%'||left(p_query,200)||'%')
   and (coalesce(p_channel,'')='' or v.channel_id=p_channel)
   and (p_status='all' or p_status='visible' and v.is_visible and c.deleted_at is null and c.is_visible
    or p_status='hidden' and (not v.is_visible or c.deleted_at is not null or not c.is_visible))
 ), page as (select * from matches order by updated_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create or replace function ms_library_private.list_videos(p_query text,p_status text,p_channel text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$select ms_library_private.list_media(p_query,p_status,p_channel,p_offset,false)$$;
create function public.ms_library_admin_shorts(p_query text default '',p_status text default 'all',p_channel text default '',p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select ms_library_private.list_media(p_query,p_status,p_channel,p_offset,true)$$;
revoke all on function ms_library_private.list_media(text,text,text,integer,boolean),public.ms_library_admin_shorts(text,text,text,integer) from public,anon;
grant execute on function ms_library_private.list_media(text,text,text,integer,boolean),public.ms_library_admin_shorts(text,text,text,integer) to authenticated;
