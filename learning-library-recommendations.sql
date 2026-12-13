create or replace function public.ignite_library_recommendation_signals()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'views', (
      select coalesce(jsonb_object_agg(code,views),'{}'::jsonb)
      from (
        select substring(page from 9) as code,sum(views) as views
        from ignite_private.analytics_pages
        where day >= (now() at time zone 'Asia/Seoul')::date - 29
          and page like 'session:%'
        group by page
      ) daily_totals
    ),
    'playlists', (
      select coalesce(jsonb_object_agg(session_id,lists),'{}'::jsonb)
      from (
        select i.session_id,count(*) as lists
        from public.ignite_playlists p
        join public.ignite_playlist_items i on i.playlist_id=p.id
        where p.user_id=u.id
        group by i.session_id
      ) member_totals
    )
  )
  from auth.users u
  where u.id=(select auth.uid()) and u.email_confirmed_at is not null;
$$;

revoke all on function public.ignite_library_recommendation_signals() from public,anon,authenticated;
grant execute on function public.ignite_library_recommendation_signals() to authenticated;
