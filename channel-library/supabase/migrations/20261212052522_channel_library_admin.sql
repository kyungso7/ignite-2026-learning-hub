-- Privileged code and role assignments stay outside the exposed public schema.
create schema if not exists ms_library_private;
revoke all on schema ms_library_private from public,anon,authenticated;
grant usage on schema ms_library_private to authenticated;
create table ms_library_private.admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 is_primary boolean not null default false,
 granted_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create table ms_library_private.audit_log (
 id bigint generated always as identity primary key,
 actor_id uuid references auth.users(id) on delete set null,
 action text not null,
 target_id text not null,
 created_at timestamptz not null default now()
);
alter table ms_library_private.admins enable row level security;
alter table ms_library_private.audit_log enable row level security;
revoke all on all tables in schema ms_library_private from public,anon,authenticated;
insert into ms_library_private.admins(user_id,is_primary)
 select id,true from auth.users where lower(email)='kyoungsoo@futureworkers.club' and email_confirmed_at is not null and deleted_at is null;

alter table public.ms_library_channels add column deleted_at timestamptz;
alter table public.ms_library_videos add column is_visible boolean not null default true;
create index ms_library_channels_active_idx on public.ms_library_channels(id) where deleted_at is null;

create function ms_library_private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
  and (lower(u.email)='kyoungsoo@futureworkers.club' or exists(select 1 from ms_library_private.admins a where a.user_id=u.id))
 );
$$;
create function ms_library_private.require_admin() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not ms_library_private.is_admin() then
  raise exception using errcode='42501',message='관리자 권한이 필요합니다.';
 end if;
end;
$$;
create function ms_library_private.admin_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then return jsonb_build_object('is_admin',false,'is_primary',false); end if;
 return jsonb_build_object('is_admin',ms_library_private.is_admin(),'is_primary',
  exists(select 1 from ms_library_private.admins a where a.user_id=auth.uid() and a.is_primary));
end;
$$;

-- Public reads exclude hidden videos and deleted channels, even with an admin session.
drop policy "Public channel catalog" on public.ms_library_channels;
drop policy "Public video catalog" on public.ms_library_videos;
create policy "Active channel catalog" on public.ms_library_channels for select to anon,authenticated using (deleted_at is null);
create policy "Visible video catalog" on public.ms_library_videos for select to anon,authenticated using
 (is_visible and exists(select 1 from public.ms_library_channels c where c.id=channel_id and c.deleted_at is null));
revoke insert,update,delete,truncate,references,trigger on public.ms_library_channels,public.ms_library_videos from anon,authenticated;
create function public.ms_library_catalog_page(p_offset integer default 0,p_limit integer default 1000) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'channels',case when coalesce(p_offset,0)=0 then (select coalesce(jsonb_agg(c.data order by c.id),'[]'::jsonb) from public.ms_library_channels c where c.deleted_at is null) else '[]'::jsonb end,
 'total',(select count(*) from public.ms_library_videos v where v.is_visible),
 'videos',(select coalesce(jsonb_agg(page.data order by page.id),'[]'::jsonb) from
  (select v.id,v.data from public.ms_library_videos v where v.is_visible order by v.id
   limit least(greatest(coalesce(p_limit,1000),1),1000) offset greatest(coalesce(p_offset,0),0)) page));
$$;
revoke all on function public.ms_library_catalog_page(integer,integer) from public;
grant execute on function public.ms_library_catalog_page(integer,integer) to anon,authenticated;

create function ms_library_private.list_channels(p_query text,p_status text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select c.id,c.data,c.deleted_at,c.updated_at,
   (select count(*) from public.ms_library_videos v where v.channel_id=c.id) as video_count
  from public.ms_library_channels c where
   (coalesce(p_query,'')='' or c.data->>'name' ilike '%'||left(p_query,200)||'%' or c.id ilike '%'||left(p_query,200)||'%')
   and (p_status='all' or p_status='deleted' and c.deleted_at is not null or p_status='active' and c.deleted_at is null)
 ), page as (select * from matches order by lower(data->>'name'),id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by lower(data->>'name'),id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create function ms_library_private.list_videos(p_query text,p_status text,p_channel text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select v.id,v.channel_id,v.data,v.is_visible,v.updated_at,c.deleted_at as channel_deleted_at
  from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id where
   (coalesce(p_query,'')='' or v.data->>'title' ilike '%'||left(p_query,200)||'%' or v.data->>'channel_name' ilike '%'||left(p_query,200)||'%' or v.id ilike '%'||left(p_query,200)||'%')
   and (coalesce(p_channel,'')='' or v.channel_id=p_channel)
   and (p_status='all' or p_status='visible' and v.is_visible and c.deleted_at is null or p_status='hidden' and (not v.is_visible or c.deleted_at is not null))
 ), page as (select * from matches order by updated_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create function ms_library_private.list_members(p_query text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform ms_library_private.require_admin();
 with matches as (
  select u.id,u.email,u.created_at,u.last_sign_in_at,u.email_confirmed_at,
   (u.email_confirmed_at is not null and (a.user_id is not null or lower(u.email)='kyoungsoo@futureworkers.club')) as is_admin,
   (coalesce(a.is_primary,false) or lower(u.email)='kyoungsoo@futureworkers.club') as is_primary
  from auth.users u left join ms_library_private.admins a on a.user_id=u.id
  where u.deleted_at is null and u.email is not null and (coalesce(p_query,'')='' or u.email ilike '%'||left(p_query,200)||'%')
 ), page as (select * from matches order by created_at desc,id limit 50 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id) from page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create function ms_library_private.add_channel(p_handle text,p_name text,p_topics text[],p_language text,p_kind text,p_description text) returns text
language plpgsql security definer set search_path='' as $$
declare channel_id text; channel_data jsonb;
begin
 perform ms_library_private.require_admin();
 if p_handle is null or p_handle !~ '^@[[:alnum:]_.-]{1,100}$' or p_name is null or length(trim(p_name)) not between 1 and 150 then
  raise exception using errcode='22023',message='채널 핸들과 이름을 확인해 주세요.';
 end if;
 if p_topics is null or cardinality(p_topics) not between 1 and 8 or not p_topics <@ array['Copilot','Microsoft 365','Power Platform','Fabric & Power BI','Azure & AI','보안 & 관리','개발 도구','Windows']::text[]
  or p_language is null or p_language not in ('ko','en') or p_kind is null or p_kind not in ('official','community') or length(coalesce(p_description,''))>2000 then
  raise exception using errcode='22023',message='주제, 언어, 유형 및 설명을 확인해 주세요.';
 end if;
 channel_id:=lower(p_handle);
 channel_data:=jsonb_build_object('id',channel_id,'key','channel:'||channel_id,'handle',p_handle,'name',trim(p_name),'url','https://www.youtube.com/'||p_handle,
  'topics',to_jsonb(p_topics),'language',p_language,'kind',p_kind,'description',coalesce(p_description,''),'rank',1100,'subscriber_count',0,'subscribers','','source','admin','captured_at',to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD'));
 if exists(select 1 from public.ms_library_channels c where c.id=channel_id) then
  raise exception using errcode='23505',message='이미 등록된 채널입니다. 삭제된 채널은 복구해 주세요.';
 end if;
 insert into public.ms_library_channels(id,data) values(channel_id,channel_data);
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),'add_channel',channel_id);
 return channel_id;
end;
$$;
create function ms_library_private.set_channel_deleted(p_id text,p_deleted boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform ms_library_private.require_admin();
 if p_deleted is null then raise exception '삭제 상태가 필요합니다.'; end if;
 update public.ms_library_channels set deleted_at=case when p_deleted then now() else null end,updated_at=now() where id=p_id;
 if not found then raise exception '채널을 찾을 수 없습니다.'; end if;
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),case when p_deleted then 'delete_channel' else 'restore_channel' end,p_id);
end;
$$;
create function ms_library_private.set_video_visible(p_id text,p_visible boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform ms_library_private.require_admin();
 if p_visible is null then raise exception '공개 상태가 필요합니다.'; end if;
 update public.ms_library_videos set is_visible=p_visible,updated_at=now() where id=p_id;
 if not found then raise exception '영상을 찾을 수 없습니다.'; end if;
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),case when p_visible then 'show_video' else 'hide_video' end,p_id);
end;
$$;
create function ms_library_private.set_admin(p_user_id uuid,p_admin boolean) returns void
language plpgsql security definer set search_path='' as $$
declare target auth.users%rowtype;
begin
 perform ms_library_private.require_admin();
 perform pg_advisory_xact_lock(hashtext('ms_library_admin_roles'));
 -- Check again after taking the role-change lock, including if caller was revoked.
 perform ms_library_private.require_admin();
 select * into target from auth.users where id=p_user_id and deleted_at is null;
 if not found or target.email_confirmed_at is null or target.email is null then raise exception '이메일 인증을 완료한 가입자만 관리자로 지정할 수 있습니다.'; end if;
 if p_admin is null then raise exception '관리자 지정 상태가 필요합니다.'; end if;
 if not p_admin and (lower(target.email)='kyoungsoo@futureworkers.club' or exists(select 1 from ms_library_private.admins where user_id=p_user_id and is_primary)) then
  raise exception '기본 관리자 권한은 해제할 수 없습니다.';
 end if;
 if p_admin then
  insert into ms_library_private.admins(user_id,granted_by) values(p_user_id,auth.uid()) on conflict(user_id) do nothing;
 else
  delete from ms_library_private.admins where user_id=p_user_id;
 end if;
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),case when p_admin then 'grant_admin' else 'revoke_admin' end,p_user_id::text);
end;
$$;

-- Exposed wrappers retain invoker privileges. Only guarded private code elevates.
create function public.ms_library_admin_status() returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.admin_status()$$;
create function public.ms_library_admin_channels(p_query text default '',p_status text default 'active',p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.list_channels(p_query,p_status,p_offset)$$;
create function public.ms_library_admin_videos(p_query text default '',p_status text default 'all',p_channel text default '',p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.list_videos(p_query,p_status,p_channel,p_offset)$$;
create function public.ms_library_admin_members(p_query text default '',p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select ms_library_private.list_members(p_query,p_offset)$$;
create function public.ms_library_add_channel(p_handle text,p_name text,p_topics text[],p_language text,p_kind text,p_description text default '') returns text language sql security invoker set search_path='' as $$select ms_library_private.add_channel(p_handle,p_name,p_topics,p_language,p_kind,p_description)$$;
create function public.ms_library_set_channel_deleted(p_id text,p_deleted boolean) returns void language sql security invoker set search_path='' as $$select ms_library_private.set_channel_deleted(p_id,p_deleted)$$;
create function public.ms_library_set_video_visible(p_id text,p_visible boolean) returns void language sql security invoker set search_path='' as $$select ms_library_private.set_video_visible(p_id,p_visible)$$;
create function public.ms_library_set_admin(p_user_id uuid,p_admin boolean) returns void language sql security invoker set search_path='' as $$select ms_library_private.set_admin(p_user_id,p_admin)$$;
revoke all on all functions in schema ms_library_private from public,anon,authenticated;
grant execute on all functions in schema ms_library_private to authenticated;
revoke all on function public.ms_library_admin_status(),public.ms_library_admin_channels(text,text,integer),public.ms_library_admin_videos(text,text,text,integer),public.ms_library_admin_members(text,integer),public.ms_library_add_channel(text,text,text[],text,text,text),public.ms_library_set_channel_deleted(text,boolean),public.ms_library_set_video_visible(text,boolean),public.ms_library_set_admin(uuid,boolean) from public,anon;
grant execute on function public.ms_library_admin_status(),public.ms_library_admin_channels(text,text,integer),public.ms_library_admin_videos(text,text,text,integer),public.ms_library_admin_members(text,integer),public.ms_library_add_channel(text,text,text[],text,text,text),public.ms_library_set_channel_deleted(text,boolean),public.ms_library_set_video_visible(text,boolean),public.ms_library_set_admin(uuid,boolean) to authenticated;
