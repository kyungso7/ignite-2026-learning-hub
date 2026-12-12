create function ms_library_private.claim_request_mail(p_worker text,p_lease uuid) returns table(id uuid,recipient text,payload jsonb,kind text)
language plpgsql security definer set search_path='' as $$
begin
 if p_worker is null or not exists(select 1 from vault.decrypted_secrets where name='ms_library_request_mail_worker' and decrypted_secret=p_worker) then raise exception using errcode='42501',message='Invalid mail worker';end if;
 return query with picked as (
  select m.id from ms_library_private.channel_request_mail m where m.sent_at is null and m.attempts<8 and m.available_at<=now()
  and (m.first_attempt_at is null or m.first_attempt_at>now()-interval '23 hours')
  order by m.created_at limit 5 for update skip locked
 ), claimed as (
  update ms_library_private.channel_request_mail m set lease=p_lease,available_at=now()+interval '3 minutes',attempts=m.attempts+1,first_attempt_at=coalesce(m.first_attempt_at,now())
  from picked where m.id=picked.id returning m.id,m.recipient,m.payload,m.kind
 ) select c.id,c.recipient,c.payload,c.kind from claimed c;
end;
$$;
create function ms_library_private.finish_request_mail(p_id uuid,p_lease uuid,p_error text,p_provider_id text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update ms_library_private.channel_request_mail set sent_at=case when p_error is null then now() else null end,
 last_error=left(p_error,80),provider_id=left(p_provider_id,100),lease=null,
 available_at=now()+make_interval(mins=>least(120,5*attempts))
 where id=p_id and lease=p_lease and sent_at is null;
 return found;
end;
$$;
create function public.ms_library_claim_request_mail(p_worker text,p_lease uuid) returns table(id uuid,recipient text,payload jsonb,kind text)
language sql security invoker set search_path='' as $$select * from ms_library_private.claim_request_mail(p_worker,p_lease)$$;
create function public.ms_library_finish_request_mail(p_id uuid,p_lease uuid,p_error text default null,p_provider_id text default null) returns boolean
language sql security invoker set search_path='' as $$select ms_library_private.finish_request_mail(p_id,p_lease,p_error,p_provider_id)$$;
grant usage on schema ms_library_private to service_role;
revoke all on function ms_library_private.claim_request_mail(text,uuid),ms_library_private.finish_request_mail(uuid,uuid,text,text),public.ms_library_claim_request_mail(text,uuid),public.ms_library_finish_request_mail(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function ms_library_private.claim_request_mail(text,uuid),ms_library_private.finish_request_mail(uuid,uuid,text,text),public.ms_library_claim_request_mail(text,uuid),public.ms_library_finish_request_mail(uuid,uuid,text,text) to service_role;

-- Production scheduler (kept out of the local database fixture).
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$begin
 if not exists(select 1 from vault.secrets where name='ms_library_request_mail_worker') then
  perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'ms_library_request_mail_worker');
 end if;
end;$$;
select cron.schedule('ms-library-channel-request-mail','* * * * *',$job$
 select net.http_post(
  url:='https://qghntdtpalrbcvdixcvk.supabase.co/functions/v1/channel-request-mail',
  headers:=jsonb_build_object('Content-Type','application/json','X-Library-Worker',s.decrypted_secret),
  body:='{}'::jsonb,timeout_milliseconds:=55000)
 from vault.decrypted_secrets s where s.name='ms_library_request_mail_worker'
 and exists(select 1 from ms_library_private.channel_request_mail m where m.sent_at is null and m.attempts<8 and m.available_at<=now()
 and (m.first_attempt_at is null or m.first_attempt_at>now()-interval '23 hours'));
$job$);
