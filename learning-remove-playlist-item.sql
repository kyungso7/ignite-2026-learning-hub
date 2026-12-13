create or replace function public.ignite_remove_playlist_item(
  p_expected_user_id uuid,
  p_playlist_id uuid,
  p_session_id text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
begin
  if member_id is null or member_id is distinct from p_expected_user_id
    or not exists (select 1 from auth.users u where u.id=member_id and u.email_confirmed_at is not null) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.ignite_playlists p where p.id=p_playlist_id and p.user_id=member_id
  ) then
    raise exception 'Playlist access denied' using errcode='42501';
  end if;
  delete from public.ignite_playlist_items i using public.ignite_playlists p
    where i.playlist_id=p.id and p.id=p_playlist_id and p.user_id=member_id
      and i.session_id=p_session_id;
  return found;
end;
$$;

revoke all on function public.ignite_remove_playlist_item(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ignite_remove_playlist_item(uuid,uuid,text) to authenticated;
