alter table public.ms_library_videos add column statistics_checked_at timestamptz;
create index ms_library_statistics_due_idx on public.ms_library_videos(statistics_checked_at,id) where deleted_at is null;
create function ms_library_private.statistics_candidates(p_shard integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_shard is null or p_shard not between 0 and 3 then raise exception 'Invalid statistics shard';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id)),'[]'::jsonb) from (
  select v.id from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id
  where v.deleted_at is null and v.is_visible and c.deleted_at is null and c.is_visible
  and (v.statistics_checked_at is null or v.statistics_checked_at<now()-interval '23 hours')
  and get_byte(decode(md5(v.id),'hex'),0)%4=p_shard
  order by v.statistics_checked_at nulls first,v.id limit 10000) q);
end;$$;
create function ms_library_private.save_statistics(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb; clean jsonb; n integer; total integer:=0;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>50 then raise exception 'Invalid statistics batch';end if;
 for r in select value from jsonb_array_elements(p_items) loop
  if coalesce(r->>'id','')!~'^[A-Za-z0-9_-]{11}$' then raise exception 'Invalid statistics ID';end if;
  if r->>'unavailable'='true' then
   update public.ms_library_videos set statistics_checked_at=now() where id=r->>'id' and deleted_at is null;
   continue;
  end if;
  if jsonb_typeof(r->'view_count') is distinct from 'number' or coalesce(r->>'view_count','')!~'^(0|[1-9][0-9]{0,15})$' or (r->>'view_count')::numeric>9007199254740991 then raise exception 'Invalid view count';end if;
  if r->'like_count' is not null and r->'like_count'<>'null'::jsonb and (jsonb_typeof(r->'like_count') is distinct from 'number' or coalesce(r->>'like_count','')!~'^(0|[1-9][0-9]{0,15})$' or (r->>'like_count')::numeric>9007199254740991) then raise exception 'Invalid like count';end if;
  clean:=jsonb_build_object('view_count',r->'view_count','like_count',r->'like_count');
  if r ? 'published_at' then
   if r->>'published_at' is null then raise exception 'Invalid published date';end if;
   clean:=clean||jsonb_build_object('published_at',(r->>'published_at')::timestamptz,'published_label',to_char((r->>'published_at')::timestamptz at time zone 'Asia/Seoul','YYYY-MM-DD'));
  end if;
  update public.ms_library_videos v set data=v.data||clean,statistics_checked_at=now(),updated_at=case when v.data is distinct from v.data||clean then now() else v.updated_at end
   where v.id=r->>'id' and v.deleted_at is null and v.is_visible and exists(select 1 from public.ms_library_channels c where c.id=v.channel_id and c.deleted_at is null and c.is_visible);
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end;$$;
create function public.ms_library_statistics_candidates(p_shard integer) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.statistics_candidates(p_shard)$$;
create function public.ms_library_save_statistics(p_items jsonb) returns integer language sql security invoker set search_path='' as $$select ms_library_private.save_statistics(p_items)$$;
revoke all on function ms_library_private.statistics_candidates(integer),ms_library_private.save_statistics(jsonb),public.ms_library_statistics_candidates(integer),public.ms_library_save_statistics(jsonb) from public,anon,authenticated;
grant execute on function ms_library_private.statistics_candidates(integer),ms_library_private.save_statistics(jsonb),public.ms_library_statistics_candidates(integer),public.ms_library_save_statistics(jsonb) to service_role;
create or replace function ms_library_cache.video_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','title',d->'title','title_ko',d->'title_ko','hashtags',d->'hashtags','channel_id',d->'channel_id','topics',d->'topics','language',d->'language',
 'duration',d->'duration','published_label',d->'published_label','published_at',d->'published_at','views',d->'views','view_count',d->'view_count','like_count',d->'like_count','views_label',d->'views_label','thumbnail',d->'thumbnail','format',d->'format','rank',d->'rank'));
$$;
