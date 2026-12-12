alter table ms_library_private.catalog_clock add column last_write_tx bigint;
create or replace function ms_library_private.bump_catalog_clock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from ms_library_private.catalog_clock where id and last_write_tx=txid_current()) then return null;end if;
 update ms_library_private.catalog_clock set revision=revision+1,last_write_tx=txid_current();
 return null;
end;$$;

