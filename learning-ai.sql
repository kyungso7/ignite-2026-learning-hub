begin;

create table if not exists ignite_private.ai_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('openai','claude','gemini','grok','copilot')),
  model text not null,
  secret_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);
create table if not exists ignite_private.ai_materials (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  session_title text not null,
  provider text not null,
  kind text not null check (kind in ('manual','slides','infographic')),
  created_at timestamptz not null default now(),
  material jsonb
);
create index if not exists ai_materials_user_created on ignite_private.ai_materials(user_id,created_at desc,id desc);
alter table ignite_private.ai_connections enable row level security;
alter table ignite_private.ai_materials enable row level security;
revoke all on ignite_private.ai_connections, ignite_private.ai_materials from public, anon, authenticated, service_role;

create or replace function ignite_private.delete_ai_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end;
$$;
revoke all on function ignite_private.delete_ai_secret() from public, anon, authenticated;
drop trigger if exists delete_ai_secret on ignite_private.ai_connections;
create trigger delete_ai_secret after delete on ignite_private.ai_connections
for each row execute function ignite_private.delete_ai_secret();

create or replace function public.ignite_ai_connections() returns table(provider text, model text)
language sql stable security definer set search_path = '' as $$
  select c.provider,c.model from ignite_private.ai_connections c
  where c.user_id = auth.uid() order by c.updated_at desc;
$$;

create or replace function public.ignite_ai_set_connection(p_user uuid,p_provider text,p_model text,p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare secret_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':ai-connections',0));
  if p_secret is null then
    delete from ignite_private.ai_connections c where c.user_id=p_user and c.provider=p_provider;
    return;
  end if;
  select c.secret_id into secret_id from ignite_private.ai_connections c
  where c.user_id=p_user and c.provider=p_provider;
  if secret_id is null then
    secret_id := vault.create_secret(p_secret);
    insert into ignite_private.ai_connections(user_id,provider,model,secret_id)
    values(p_user,p_provider,p_model,secret_id);
  else
    perform vault.update_secret(secret_id,p_secret);
    update ignite_private.ai_connections c set model=p_model,updated_at=now()
    where c.user_id=p_user and c.provider=p_provider;
  end if;
end;
$$;

create or replace function public.ignite_ai_private_connection(p_user uuid,p_provider text)
returns table(model text,secret text) language sql stable security definer set search_path = '' as $$
  select c.model,s.decrypted_secret from ignite_private.ai_connections c
  join vault.decrypted_secrets s on s.id=c.secret_id
  where c.user_id=p_user and c.provider=p_provider;
$$;

create or replace function public.ignite_ai_begin(p_user uuid,p_id uuid,p_session text,p_title text,p_provider text,p_kind text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':ai-generation',0));
  if exists(select 1 from ignite_private.ai_materials m where m.id=p_id and m.user_id=p_user and m.material is not null) then
    return 'saved';
  end if;
  delete from ignite_private.ai_materials m
  where m.user_id=p_user and m.material is null and m.created_at < now()-interval '4 minutes';
  if exists(select 1 from ignite_private.ai_materials m where m.user_id=p_user and m.material is null) then
    return 'busy';
  end if;
  insert into ignite_private.ai_materials(id,user_id,session_id,session_title,provider,kind)
  values(p_id,p_user,p_session,p_title,p_provider,p_kind);
  return 'started';
end;
$$;

create or replace function public.ignite_ai_finish(p_user uuid,p_id uuid,p_material jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_material is null then
    delete from ignite_private.ai_materials where id=p_id and user_id=p_user and material is null;
  else
    update ignite_private.ai_materials set material=p_material where id=p_id and user_id=p_user and material is null;
    if not found then raise exception 'Pending material not found'; end if;
  end if;
end;
$$;

create or replace function public.ignite_ai_saved(p_id uuid default null,p_before timestamptz default null,p_cursor uuid default null)
returns table(id uuid,session_id text,session_title text,provider text,kind text,created_at timestamptz,title text,material jsonb)
language sql stable security definer set search_path = '' as $$
  select m.id,m.session_id,m.session_title,m.provider,m.kind,m.created_at,m.material->>'title',
    case when p_id is not null then m.material end
  from ignite_private.ai_materials m
  where m.user_id=auth.uid() and m.material is not null
    and (p_id is null or m.id=p_id)
    and (p_before is null or (m.created_at,m.id)<(p_before,p_cursor))
  order by m.created_at desc,m.id desc limit 31;
$$;

revoke all on function public.ignite_ai_connections(), public.ignite_ai_saved(uuid,timestamptz,uuid),
  public.ignite_ai_set_connection(uuid,text,text,text), public.ignite_ai_private_connection(uuid,text),
  public.ignite_ai_begin(uuid,uuid,text,text,text,text), public.ignite_ai_finish(uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.ignite_ai_connections(), public.ignite_ai_saved(uuid,timestamptz,uuid) to authenticated;
grant execute on function public.ignite_ai_set_connection(uuid,text,text,text), public.ignite_ai_private_connection(uuid,text),
  public.ignite_ai_begin(uuid,uuid,text,text,text,text), public.ignite_ai_finish(uuid,uuid,jsonb) to service_role;
commit;
