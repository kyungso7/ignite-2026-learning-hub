create or replace function public.ms_library_video_detail(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('description',left(data->>'description',10000),'hashtags',coalesce(data->'hashtags','[]'::jsonb)) from public.ms_library_videos where id=p_id;
$$;
