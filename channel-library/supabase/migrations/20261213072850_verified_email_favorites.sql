create function ms_library_private.can_favorite() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=(select auth.uid()) and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false));
$$;
revoke all on function ms_library_private.can_favorite() from public,anon;
grant execute on function ms_library_private.can_favorite() to authenticated,service_role;
alter policy "Insert own library" on public.ms_library_state with check ((select auth.uid())=user_id and (not saved or (select ms_library_private.can_favorite())));
alter policy "Update own library" on public.ms_library_state with check ((select auth.uid())=user_id and (not saved or (select ms_library_private.can_favorite())));
