-- Verified user requests; privileged records are never directly exposed through the API.
create table ms_library_private.channel_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 applicant_email text not null,
 handle text not null,
 channel_name text not null,
 action text not null check(action in ('add','delete','hide')),
 topics text[] not null,
 language text not null check(language in ('ko','en')),
 description text not null,
 reason text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 review_note text not null default '',
 check(status <> 'rejected' or length(btrim(review_note)) between 1 and 2000)
);
create index channel_requests_handle_date_idx on ms_library_private.channel_requests(handle,submitted_at desc);
create index channel_requests_owner_date_idx on ms_library_private.channel_requests(user_id,submitted_at desc);
create index channel_requests_status_date_idx on ms_library_private.channel_requests(status,submitted_at desc);
create unique index channel_requests_pending_idx on ms_library_private.channel_requests(handle) where status='pending';
create table ms_library_private.channel_request_mail (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references ms_library_private.channel_requests(id) on delete cascade,
 kind text not null check(kind in ('received','result')),
 recipient text not null,
 payload jsonb not null,
 created_at timestamptz not null default now(),
 available_at timestamptz not null default now(),
 first_attempt_at timestamptz,
 attempts integer not null default 0,
 lease uuid,
 sent_at timestamptz,
 last_error text,
 provider_id text
);
create index channel_request_mail_request_idx on ms_library_private.channel_request_mail(request_id,kind,created_at desc);
create index channel_request_mail_pending_idx on ms_library_private.channel_request_mail(available_at) where sent_at is null;
alter table ms_library_private.channel_requests enable row level security;
alter table ms_library_private.channel_request_mail enable row level security;
revoke all on ms_library_private.channel_requests,ms_library_private.channel_request_mail from public,anon,authenticated;

create function ms_library_private.require_verified() returns text
language plpgsql stable security definer set search_path='' as $$
declare email text;
begin
 select u.email into email from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null;
 if email is null then raise exception using errcode='42501',message='이메일 인증 후 로그인한 계정만 신청할 수 있습니다.';end if;
 return email;
end;
$$;
-- A calendar month in Korea, including end-of-month clamping (not a fixed 30 days).
create function ms_library_private.request_next_date(p_date timestamptz) returns timestamptz
language sql immutable set search_path='' as $$select ((p_date at time zone 'Asia/Seoul')+interval '1 month') at time zone 'Asia/Seoul'$$;

create function ms_library_private.enqueue_request_mail(p_id uuid,p_kind text) returns uuid
language plpgsql security definer set search_path='' as $$
declare r ms_library_private.channel_requests; job uuid;
begin
 select * into strict r from ms_library_private.channel_requests where id=p_id;
 insert into ms_library_private.channel_request_mail(request_id,kind,recipient,payload)
 values(r.id,p_kind,case when p_kind='received' then 'kyoungsoo@futureworkers.club' else r.applicant_email end,
 jsonb_build_object('id',r.id,'handle',r.handle,'channel_name',r.channel_name,'action',r.action,'status',r.status,
 'reason',r.reason,'review_note',r.review_note,'applicant_email',r.applicant_email,'submitted_at',r.submitted_at)) returning id into job;
 return job;
end;
$$;

create function ms_library_private.submit_channel_request(p_handle text,p_name text,p_action text,p_topics text[],p_language text,p_description text,p_reason text,p_ownership boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare email text; v_handle text; latest ms_library_private.channel_requests; new_id uuid;
begin
 email:=ms_library_private.require_verified();
 v_handle:=lower(normalize(btrim(p_handle),NFC));
 if v_handle is null or v_handle !~ '^@[[:alnum:]_.-]{1,100}$' then raise exception 'YouTube @핸들 주소를 입력해 주세요.';end if;
 if p_action is null or p_action not in ('add','delete','hide') then raise exception '신청 종류를 선택해 주세요.';end if;
 if p_ownership is distinct from true then raise exception '채널 운영 또는 관리 권한 확인이 필요합니다.';end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 150 then raise exception '채널 이름은 1~150자로 입력해 주세요.';end if;
 if p_reason is null or length(btrim(p_reason)) not between 1 and 2000 then raise exception '신청 사유는 1~2000자로 입력해 주세요.';end if;
 if p_description is null or length(p_description)>2000 then raise exception '채널 설명은 2000자 이내로 입력해 주세요.';end if;
 if p_language is null or p_language not in ('ko','en') then raise exception '언어를 선택해 주세요.';end if;
 if p_topics is null or cardinality(p_topics) not between 1 and 8 or array_position(p_topics,null) is not null or not (p_topics <@ array['Copilot','Microsoft 365','Power Platform','Fabric & Power BI','Azure & AI','보안 & 관리','개발 도구','Windows']) then raise exception '주제를 한 개 이상 선택해 주세요.';end if;
 -- Global canonical-address lock prevents concurrent requests and alternate accounts bypassing the interval.
 perform pg_advisory_xact_lock(hashtextextended('ms-library-request:'||v_handle,0));
 select * into latest from ms_library_private.channel_requests r where r.handle=v_handle order by submitted_at desc limit 1;
 if latest.status='pending' then raise exception '이 채널은 검토 중인 신청이 있습니다. 처리 완료 후 재신청해 주세요.';end if;
 if latest.id is not null and now()<ms_library_private.request_next_date(latest.submitted_at) then
  raise exception '동일 채널은 % 이후 재신청할 수 있습니다.',to_char(ms_library_private.request_next_date(latest.submitted_at) at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI')||' (한국 시간)';
 end if;
 if p_action='add' and exists(select 1 from public.ms_library_channels where id=v_handle and deleted_at is null) then raise exception '이미 등록된 채널입니다. 삭제 또는 숨김 신청을 선택해 주세요.';end if;
 if p_action<>'add' and not exists(select 1 from public.ms_library_channels where id=v_handle and deleted_at is null) then raise exception '등록된 채널만 삭제 또는 숨김을 신청할 수 있습니다.';end if;
 if p_action='hide' and exists(select 1 from public.ms_library_channels where id=v_handle and not is_visible) then raise exception '이미 숨김 상태인 채널입니다.';end if;
 insert into ms_library_private.channel_requests(user_id,applicant_email,handle,channel_name,action,topics,language,description,reason)
 values(auth.uid(),email,v_handle,btrim(p_name),p_action,p_topics,p_language,btrim(p_description),btrim(p_reason)) returning id into new_id;
 perform ms_library_private.enqueue_request_mail(new_id,'received');
 return jsonb_build_object('id',new_id,'status','pending');
end;
$$;

create function ms_library_private.list_requests(p_admin boolean,p_status text,p_query text,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_admin then perform ms_library_private.require_admin();else perform ms_library_private.require_verified();end if;
 with matches as (
  select r.*,ms_library_private.request_next_date(r.submitted_at) as next_eligible_at,
  (select jsonb_build_object('state',case when m.sent_at is not null then 'sent' when m.attempts>=8 or m.first_attempt_at<=now()-interval '23 hours' then 'failed' else 'queued' end,'sent_at',m.sent_at,'last_error',m.last_error)
   from ms_library_private.channel_request_mail m where m.request_id=r.id and m.kind=case when r.status='pending' then 'received' else 'result' end order by m.created_at desc,m.id desc limit 1) as mail
  from ms_library_private.channel_requests r where (p_admin or r.user_id=auth.uid())
  and (coalesce(p_status,'all')='all' or r.status=p_status)
  and (coalesce(p_query,'')='' or r.handle ilike '%'||left(p_query,200)||'%' or r.channel_name ilike '%'||left(p_query,200)||'%' or (p_admin and r.applicant_email ilike '%'||left(p_query,200)||'%'))
 ) select jsonb_build_object('total',(select count(*) from matches),'items',coalesce((select jsonb_agg(to_jsonb(page) order by submitted_at desc,id desc) from (select * from matches order by submitted_at desc,id desc limit 20 offset greatest(coalesce(p_offset,0),0)) page),'[]'::jsonb)) into result;
 return result;
end;
$$;
create function ms_library_private.review_request(p_id uuid,p_decision text,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r ms_library_private.channel_requests;
begin
 perform ms_library_private.require_admin();
 if p_decision is null or p_decision not in ('approved','rejected') then raise exception '승인 또는 반려를 선택해 주세요.';end if;
 if length(coalesce(p_note,''))>2000 then raise exception '처리 사유는 2000자 이내로 입력해 주세요.';end if;
 if p_decision='rejected' and length(btrim(coalesce(p_note,'')))=0 then raise exception '반려 사유를 입력해 주세요.';end if;
 select * into r from ms_library_private.channel_requests where id=p_id for update;
 if r.id is null then raise exception '신청을 찾을 수 없습니다.';end if;
 if r.status<>'pending' then raise exception '이미 처리된 신청입니다. 목록을 새로고침해 주세요.';end if;
 if p_decision='approved' then
  if r.action='add' then
   if exists(select 1 from public.ms_library_channels where id=r.handle and deleted_at is not null) then
    perform ms_library_private.set_channel_deleted(r.handle,false);
    perform ms_library_private.set_channel_visible(r.handle,true);
   else perform ms_library_private.add_channel(r.handle,r.channel_name,r.topics,r.language,'community',r.description);end if;
  elsif r.action='delete' then
   if not exists(select 1 from public.ms_library_channels where id=r.handle and deleted_at is null) then raise exception '채널이 이미 삭제되었습니다. 반려 사유에 현재 상태를 안내해 주세요.';end if;
   perform ms_library_private.set_channel_deleted(r.handle,true);
  else perform ms_library_private.set_channel_visible(r.handle,false);
  end if;
 end if;
 update ms_library_private.channel_requests set status=p_decision,review_note=btrim(coalesce(p_note,'')),reviewed_at=now(),reviewed_by=auth.uid() where id=p_id;
 perform ms_library_private.enqueue_request_mail(p_id,'result');
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),'request_'||p_decision,p_id::text);
 return jsonb_build_object('id',p_id,'status',p_decision);
end;
$$;
create function ms_library_private.resend_request_result(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r ms_library_private.channel_requests; m ms_library_private.channel_request_mail;
begin
 perform ms_library_private.require_admin();
 select * into r from ms_library_private.channel_requests where id=p_id for update;
 if r.id is null or r.status='pending' then raise exception '처리가 완료된 신청만 결과 메일을 재발송할 수 있습니다.';end if;
 select * into m from ms_library_private.channel_request_mail where request_id=p_id and kind='result' order by created_at desc,id desc limit 1;
 if m.sent_at is null and m.attempts<8 and (m.first_attempt_at is null or m.first_attempt_at>now()-interval '23 hours') then raise exception '이미 발송 대기 중입니다.';end if;
 if m.created_at>now()-interval '1 minute' then raise exception '1분 후 다시 발송해 주세요.';end if;
 perform ms_library_private.enqueue_request_mail(p_id,'result');
 insert into ms_library_private.audit_log(actor_id,action,target_id) values(auth.uid(),'request_resend',p_id::text);
end;
$$;

create function public.ms_library_submit_request(p_handle text,p_name text,p_action text,p_topics text[],p_language text,p_description text,p_reason text,p_ownership boolean) returns jsonb
language sql security invoker set search_path='' as $$select ms_library_private.submit_channel_request(p_handle,p_name,p_action,p_topics,p_language,p_description,p_reason,p_ownership)$$;
create function public.ms_library_my_requests(p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select ms_library_private.list_requests(false,'all','',p_offset)$$;
create function public.ms_library_admin_requests(p_status text default 'pending',p_query text default '',p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select ms_library_private.list_requests(true,p_status,p_query,p_offset)$$;
create function public.ms_library_review_request(p_id uuid,p_decision text,p_note text default '') returns jsonb
language sql security invoker set search_path='' as $$select ms_library_private.review_request(p_id,p_decision,p_note)$$;
create function public.ms_library_resend_request_result(p_id uuid) returns void
language sql security invoker set search_path='' as $$select ms_library_private.resend_request_result(p_id)$$;

-- Explicit function grants; the internal enqueuer is callable only by the function owner.
revoke all on function ms_library_private.require_verified(),ms_library_private.request_next_date(timestamptz),ms_library_private.enqueue_request_mail(uuid,text),ms_library_private.submit_channel_request(text,text,text,text[],text,text,text,boolean),ms_library_private.list_requests(boolean,text,text,integer),ms_library_private.review_request(uuid,text,text),ms_library_private.resend_request_result(uuid) from public,anon,authenticated;
grant execute on function ms_library_private.submit_channel_request(text,text,text,text[],text,text,text,boolean),ms_library_private.list_requests(boolean,text,text,integer),ms_library_private.review_request(uuid,text,text),ms_library_private.resend_request_result(uuid) to authenticated;
revoke all on function public.ms_library_submit_request(text,text,text,text[],text,text,text,boolean),public.ms_library_my_requests(integer),public.ms_library_admin_requests(text,text,integer),public.ms_library_review_request(uuid,text,text),public.ms_library_resend_request_result(uuid) from public,anon;
grant execute on function public.ms_library_submit_request(text,text,text,text[],text,text,text,boolean),public.ms_library_my_requests(integer),public.ms_library_admin_requests(text,text,integer),public.ms_library_review_request(uuid,text,text),public.ms_library_resend_request_result(uuid) to authenticated;
