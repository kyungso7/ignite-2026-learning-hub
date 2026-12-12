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
   on conflict(id) do update set data=public.ms_library_videos.data||excluded.data,updated_at=now()
   where public.ms_library_videos.data is distinct from (public.ms_library_videos.data||excluded.data);
  get diagnostics n=row_count;count_changed:=count_changed+n;
 end loop;
 return count_changed;
end;
$$;
