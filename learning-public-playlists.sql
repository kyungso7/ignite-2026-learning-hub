begin;

alter table public.ignite_playlists
  add column if not exists public_author text
    check (public_author is null or char_length(btrim(public_author)) between 1 and 40),
  add column if not exists published_at timestamptz;

create index if not exists ignite_playlists_public_order
  on public.ignite_playlists (published_at desc,id desc)
  where published_at is not null and public_author is not null;

create or replace function public.ignite_publish_playlist(
  p_expected_user_id uuid, p_playlist_id uuid, p_author text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
begin
  if member_id is null or member_id is distinct from p_expected_user_id
    or not exists (select 1 from auth.users where id=member_id and email_confirmed_at is not null) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  if p_author is not null and (char_length(btrim(p_author)) not between 1 and 40 or position('@' in p_author)>0) then
    raise exception 'Invalid public display name' using errcode='22023';
  end if;
  update public.ignite_playlists p
    set public_author=btrim(p_author),
        published_at=case when p_author is null then null else coalesce(p.published_at,now()) end
    where p.id=p_playlist_id and p.user_id=member_id;
  if not found then raise exception 'Playlist access denied' using errcode='42501'; end if;
  return p_author is not null;
end;
$$;

create or replace function public.ignite_public_playlists(p_id uuid default null,p_offset integer default 0)
returns table(id uuid,name text,author text,published_at timestamptz,video_count bigint,session_ids text[])
language sql stable security definer set search_path = '' as $$
  select p.id,p.name,p.public_author,p.published_at,
    (select count(*) from public.ignite_playlist_items i where i.playlist_id=p.id),
    case when p_id is not null then array(
      select i.session_id from public.ignite_playlist_items i where i.playlist_id=p.id
      order by i.added_at,i.session_id
    ) end
  from public.ignite_playlists p
  where p.published_at is not null and p.public_author is not null and (p_id is null or p.id=p_id)
  order by p.published_at desc,p.id desc
  limit 25 offset case when p_id is null then greatest(coalesce(p_offset,0),0) else 0 end;
$$;

revoke all on function public.ignite_publish_playlist(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ignite_publish_playlist(uuid,uuid,text) to authenticated;
revoke all on function public.ignite_public_playlists(uuid,integer) from public,anon,authenticated;
grant execute on function public.ignite_public_playlists(uuid,integer) to anon,authenticated;
commit;
