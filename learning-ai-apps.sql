begin;

create or replace function public.ignite_ai_import(
  p_id uuid, p_session text, p_title text, p_provider text, p_kind text, p_material jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  learner uuid := auth.uid();
  section jsonb;
  point jsonb;
begin
  if learner is null or not exists (
    select 1 from auth.users where id=learner and email_confirmed_at is not null
  ) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  if p_id is null or coalesce(p_provider,'') not in ('codex_app','claude_app','antigravity_app','grok_app')
    or coalesce(p_kind,'') not in ('manual','slides','infographic')
    or coalesce(length(p_session),0) not between 1 and 100
    or coalesce(length(p_title),0) not between 1 and 480
    or coalesce(pg_column_size(p_material),0) not between 1 and 80000
    or jsonb_typeof(p_material) is distinct from 'object'
    or coalesce(length(trim(p_material->>'title')),0) not between 1 and 150
    or coalesce(length(trim(p_material->>'summary')),0) not between 1 and 900
    or coalesce(p_material->>'video','') !~ '^[A-Za-z0-9_-]{11}$'
    or jsonb_typeof(p_material->'sections') is distinct from 'array' then
    raise exception 'Invalid learning material' using errcode='22023';
  end if;
  if jsonb_array_length(p_material->'sections') not between 2 and 10 then
    raise exception 'Invalid material sections' using errcode='22023';
  end if;
  for section in select value from jsonb_array_elements(p_material->'sections') loop
    if jsonb_typeof(section) is distinct from 'object'
      or coalesce(length(trim(section->>'heading')),0) not between 1 and 120
      or coalesce(length(section->>'note'),0)>1000
      or jsonb_typeof(section->'points') is distinct from 'array' then
      raise exception 'Invalid material section' using errcode='22023';
    end if;
    if jsonb_array_length(section->'points') not between 1 and 6 then
      raise exception 'Invalid material points' using errcode='22023';
    end if;
    for point in select value from jsonb_array_elements(section->'points') loop
      if jsonb_typeof(point) is distinct from 'string' or length(trim(point #>> '{}')) not between 1 and 900 then
        raise exception 'Invalid material point' using errcode='22023';
      end if;
    end loop;
  end loop;
  insert into ignite_private.ai_materials(id,user_id,session_id,session_title,provider,kind,material)
  values(p_id,learner,p_session,p_title,p_provider,p_kind,
    jsonb_build_object('title',p_material->>'title','summary',p_material->>'summary',
      'video',p_material->>'video','sections',p_material->'sections','source','구독 앱에서 가져온 자료'))
  on conflict (id) do nothing;
  if not exists(select 1 from ignite_private.ai_materials where id=p_id and user_id=learner and material is not null) then
    raise exception 'Material ID unavailable' using errcode='23505';
  end if;
  return p_id;
end;
$$;

revoke all on function public.ignite_ai_import(uuid,text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ignite_ai_import(uuid,text,text,text,text,jsonb) to authenticated;
revoke execute on function public.ignite_ai_connections() from authenticated;
revoke execute on function public.ignite_ai_set_connection(uuid,text,text,text),
  public.ignite_ai_private_connection(uuid,text), public.ignite_ai_begin(uuid,uuid,text,text,text,text),
  public.ignite_ai_finish(uuid,uuid,jsonb) from service_role;
commit;
