alter table public.ms_library_videos add column language_checked_at timestamptz;
alter table ms_library_private.channel_requests drop constraint channel_requests_language_check;
alter table ms_library_private.channel_requests add constraint channel_requests_language_check check(language~'^[a-z]{2,3}$');
create function ms_library_private.refresh_channel_languages() returns integer language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 with weights as (
  select v.channel_id,v.data->>'language' as language,count(*) as videos,sum(case when v.data->>'language_source'='youtube-audio' then 4 when v.data->>'language_source'='youtube-text' then 2 else 1 end) as weight
  from public.ms_library_videos v where v.deleted_at is null and v.language_checked_at is not null and coalesce(v.data->>'language','und') not in ('und','mul') group by 1,2
 ), ranked as (
  select *,sum(weight) over(partition by channel_id) as total,row_number() over(partition by channel_id order by weight desc,language) as position from weights
 ), profiles as (
  select channel_id,max(case when position=1 then case when weight::numeric/total>=.6 then language else 'mul' end end) as language,
   jsonb_agg(to_jsonb(language) order by weight desc,language) filter(where position=1 or videos>=2 and weight::numeric/total>=.08) as languages from ranked group by channel_id
 ), resolved as (
  select c.id,jsonb_build_object('language',coalesce(p.language,'und'),'languages',coalesce(p.languages,'[]'::jsonb)) as value from public.ms_library_channels c left join profiles p on p.channel_id=c.id
  where c.deleted_at is null and exists(select 1 from public.ms_library_videos v where v.channel_id=c.id and v.deleted_at is null and v.language_checked_at is not null)
 ) update public.ms_library_channels c set data=c.data||r.value,updated_at=now() from resolved r where c.id=r.id and c.data is distinct from c.data||r.value;
 get diagnostics changed=row_count;return changed;
end;$$;
create function public.ms_library_refresh_channel_languages() returns integer language sql security invoker set search_path='' as $$select ms_library_private.refresh_channel_languages()$$;
revoke all on function ms_library_private.refresh_channel_languages(),public.ms_library_refresh_channel_languages() from public,anon,authenticated;
grant execute on function ms_library_private.refresh_channel_languages(),public.ms_library_refresh_channel_languages() to service_role;
create or replace function ms_library_private.metadata_candidates(p_shard integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_shard not between 0 and 3 then raise exception 'Invalid shard';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title_original,'language',p.language)),'[]'::jsonb) from (
 select v.id,v.title_original,c.data->>'language' as language from public.ms_library_videos v join public.ms_library_channels c on c.id=v.channel_id
 where v.deleted_at is null and c.deleted_at is null and (v.metadata_retry_at is null or v.metadata_retry_at<=now())
 and (v.language_checked_at is null or v.metadata_checked_at is null or v.metadata_checked_at<now()-interval '30 days')
 and get_byte(decode(md5(v.id),'hex'),0)%4=p_shard
 order by v.metadata_checked_at nulls first,v.id limit 10000) p);
end;$$;

create or replace function ms_library_private.save_metadata(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb; n integer; total integer:=0; clean jsonb;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>100 then raise exception 'Invalid metadata batch';end if;
 for r in select value from jsonb_array_elements(p_items) loop
  if coalesce(r->>'id','')!~'^[A-Za-z0-9_-]{11}$' or jsonb_typeof(r->'description') is distinct from 'string' or length(r->>'description')>10000
   or jsonb_typeof(r->'hashtags') is distinct from 'array' or jsonb_array_length(r->'hashtags')>5000
   or exists(select 1 from jsonb_array_elements(r->'hashtags') x where jsonb_typeof(x) is distinct from 'string' or length(x#>>'{}') not between 1 and 10000)
  then raise exception 'Invalid description metadata';end if;
  if r ? 'language' and (coalesce(r->>'language','')!~'^[a-z]{2,3}$' or coalesce(r->>'language_source','') not in ('youtube-audio','youtube-text','text-script','text-detected','unknown')) then raise exception 'Invalid language metadata';end if;
  clean:=jsonb_build_object('description',r->'description','hashtags',r->'hashtags');
  if r ? 'language' then clean:=clean||jsonb_build_object('language',r->'language','language_source',r->'language_source');end if;
  update public.ms_library_videos v set data=v.data||clean,metadata_checked_at=now(),metadata_retry_at=null,language_checked_at=case when r ? 'language' then now() else v.language_checked_at end,
   updated_at=case when v.data is distinct from v.data||clean then now() else v.updated_at end
   where v.id=r->>'id' and v.title_original=r->>'title_original' and v.deleted_at is null
    and exists(select 1 from public.ms_library_channels c where c.id=v.channel_id and c.deleted_at is null);
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end;$$;

create or replace function ms_library_private.daily_upsert(p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; c jsonb; clean jsonb; count_changed integer:=0; n integer; previous_title text;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>250 then raise exception 'Invalid batch';end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if coalesce(item->>'id','') !~ '^[A-Za-z0-9_-]{11}$' or length(coalesce(item->>'title','')) not between 1 and 500 or coalesce(item->>'format','') not in ('video','short') then raise exception 'Invalid video';end if;
  select data into c from public.ms_library_channels where id=item->>'channel_id' and deleted_at is null;
  if c is null then continue;end if;
  if coalesce(item->>'thumbnail','') !~ '^https://i[.]ytimg[.]com/' then raise exception 'Only YouTube thumbnails are allowed';end if;
  select data->>'title' into previous_title from public.ms_library_videos where id=item->>'id';
  if previous_title~'[가-힣]' and item->>'title'!~'[가-힣]' then
   item:=item||jsonb_build_object('title',previous_title,'language','ko');
  elsif item->>'title'~'[가-힣]' then
   item:=item||jsonb_build_object('language','ko');
  end if;
  clean:=jsonb_strip_nulls(jsonb_build_object('id',item->'id','key','video:'||(item->>'id'),'channel_id',c->'id','channel_name',c->'name','channel_handle',c->'handle','kind',c->'kind',
   'title',item->'title','description',nullif(left(coalesce(item->>'description',''),2000),''),'topics',coalesce(item->'topics',c->'topics'),'language',coalesce(item->'language',c->'language'),
   'format',item->'format','thumbnail',item->'thumbnail','url','https://www.youtube.com/'||case when item->>'format'='short' then 'shorts/' else 'watch?v=' end||(item->>'id'),
   'published_at',item->'published_at','published_label',item->'published_label','views',item->'views','views_label',item->'views_label','duration',item->'duration','rank',c->'rank','source','youtube-rss-daily'));
  if exists(select 1 from public.ms_library_videos where id=item->>'id' and metadata_checked_at is not null) then clean:=clean-'description';end if;
  if exists(select 1 from public.ms_library_videos where id=item->>'id' and language_checked_at is not null) then clean:=clean-'language';end if;
  insert into public.ms_library_videos(id,channel_id,data) values(item->>'id',item->>'channel_id',clean)
   on conflict(id) do update set data=(case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data,updated_at=now(),language_checked_at=case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then null else public.ms_library_videos.language_checked_at end,metadata_checked_at=case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then null else public.ms_library_videos.metadata_checked_at end,metadata_retry_at=case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then null else public.ms_library_videos.metadata_retry_at end
   where public.ms_library_videos.data is distinct from ((case when public.ms_library_videos.data->>'title' is distinct from excluded.data->>'title' then public.ms_library_videos.data-'title_ko' else public.ms_library_videos.data end)||excluded.data);
  get diagnostics n=row_count;count_changed:=count_changed+n;
 end loop;
 return count_changed;
end;
$$;

create or replace function ms_library_private.add_channel(p_handle text,p_name text,p_topics text[],p_language text,p_kind text,p_description text) returns text
language plpgsql security definer set search_path='' as $$
declare channel_id text; channel_data jsonb;
begin
 perform ms_library_private.require_admin();
 if p_handle is null or p_handle !~ '^@[[:alnum:]_.-]{1,100}$' or p_name is null or length(trim(p_name)) not between 1 and 150 then
  raise exception using errcode='22023',message='채널 핸들과 이름을 확인해 주세요.';
 end if;
 if p_topics is null or cardinality(p_topics) not between 1 and 8 or not p_topics <@ array['Copilot','Microsoft 365','Power Platform','Fabric & Power BI','Azure & AI','보안 & 관리','개발 도구','Windows']::text[]
  or p_language is null or p_language !~ '^[a-z]{2,3}$' or p_kind is null or p_kind not in ('official','community') or length(coalesce(p_description,''))>2000 then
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
create or replace function ms_library_private.submit_channel_request(p_handle text,p_name text,p_action text,p_topics text[],p_language text,p_description text,p_reason text,p_ownership boolean) returns jsonb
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
 if p_language is null or p_language !~ '^[a-z]{2,3}$' then raise exception '언어를 선택해 주세요.';end if;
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

create or replace function ms_library_cache.channel_card(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('id',d->'id','avatar_url',d->'avatar_url','banner_url',d->'banner_url','name',d->'name','handle',d->'handle','topics',d->'topics','language',d->'language','languages',d->'languages','kind',d->'kind','description',left(d->>'description',240),'rank',d->'rank','subscriber_count',d->'subscriber_count'));
$$;
