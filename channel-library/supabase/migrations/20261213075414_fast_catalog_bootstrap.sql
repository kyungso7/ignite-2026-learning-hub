-- Only public catalog projections leave this helper; no user/auth records are read.
create function ms_library_cache.channel_state(p_since timestamptz) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('manifest',ms_library_cache.manifest(p_since),
 'channels',coalesce((select jsonb_agg(ms_library_cache.channel_card(c.data) order by c.id) from public.ms_library_channels c where c.updated_at>p_since and c.deleted_at is null and c.is_visible),'[]'::jsonb),
 'video_counts',coalesce((select jsonb_object_agg(c.id,(select count(*) from public.ms_library_videos v where v.channel_id=c.id and v.deleted_at is null and v.is_visible)) from public.ms_library_channels c where c.deleted_at is null and c.is_visible and (c.updated_at>p_since or exists(select 1 from public.ms_library_videos v where v.channel_id=c.id and v.updated_at>p_since))),'{}'::jsonb),
 'shorts_count',(select count(*) from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where v.deleted_at is null and v.is_visible and v.is_short and c.deleted_at is null and c.is_visible));
$$;
create function public.ms_library_channel_state(p_since timestamptz) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_cache.channel_state(p_since)$$;
revoke all on function ms_library_cache.channel_state(timestamptz),public.ms_library_channel_state(timestamptz) from public;
grant execute on function ms_library_cache.channel_state(timestamptz),public.ms_library_channel_state(timestamptz) to anon,authenticated,service_role;
