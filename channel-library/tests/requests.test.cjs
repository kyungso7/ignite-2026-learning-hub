const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createFixture,root,member}=require('./browser-fixture.cjs');
test('requests require verified users, restrict private records, enforce calendar-month cooldown and apply decisions atomically',async()=>{
 const f=await createFixture(),db=f.db;
 const call=(name,args={},uid=member)=>f.call(name,args,uid);
 const args={p_handle:'@RequestTest',p_name:'신청 채널',p_action:'add',p_topics:['Copilot'],p_language:'ko',p_description:'설명',p_reason:'제가 운영하는 채널입니다.',p_ownership:true};
 await assert.rejects(call('ms_library_submit_request',args,null),/permission denied/);
 await db.exec('reset role');const unverified='00000000-0000-0000-0000-000000000003';await db.query('insert into auth.users(id,email) values($1,$2)',[unverified,'unverified@example.test']);
 await assert.rejects(call('ms_library_submit_request',args,unverified),/이메일 인증/);
 await assert.rejects(call('ms_library_submit_request',{...args,p_ownership:false}),/권한 확인/);
 const request=await call('ms_library_submit_request',args);
 const own=await call('ms_library_my_requests');assert.equal(own.total,1);assert.equal(own.items[0].handle,'@requesttest');assert.equal(own.items[0].applicant_email,'member@example.test');
 assert.equal((await call('ms_library_my_requests',{},root)).total,0);
 await assert.rejects(call('ms_library_admin_requests'),/관리자 권한/);
 await assert.rejects(call('ms_library_review_request',{p_id:request.id,p_decision:'approved'}),/관리자 권한/);
 await assert.rejects(db.query('select * from ms_library_private.channel_requests'),/permission denied/);
 await assert.rejects(call('ms_library_submit_request',{...args,p_handle:'@REQUESTTEST'},root),/검토 중/);
 await assert.rejects(call('ms_library_review_request',{p_id:request.id,p_decision:'rejected',p_note:'  '},root),/반려 사유/);
 await call('ms_library_review_request',{p_id:request.id,p_decision:'rejected',p_note:'Microsoft 관련 콘텐츠를 확인할 수 없습니다.'},root);
 assert.equal((await call('ms_library_my_requests')).items[0].review_note,'Microsoft 관련 콘텐츠를 확인할 수 없습니다.');
 await assert.rejects(call('ms_library_submit_request',args),/이후 재신청/);
 await assert.rejects(call('ms_library_submit_request',args,root),/이후 재신청/);
 await db.exec('reset role');const mails=(await db.query('select kind,recipient,payload from ms_library_private.channel_request_mail order by created_at,kind')).rows;
 assert.equal(mails.length,2);assert.equal(mails.find(x=>x.kind==='received').recipient,'kyoungsoo@futureworkers.club');assert.equal(mails.find(x=>x.kind==='result').payload.review_note,'Microsoft 관련 콘텐츠를 확인할 수 없습니다.');
 assert.equal((await db.query("select ms_library_private.request_next_date('2026-01-31 03:00:00+00') as d")).rows[0].d.toISOString(),'2026-02-28T03:00:00.000Z');
 await db.query("update ms_library_private.channel_requests set submitted_at=now()-interval '1 month'-interval '1 minute' where id=$1",[request.id]);
 const next=await call('ms_library_submit_request',args);await call('ms_library_review_request',{p_id:next.id,p_decision:'approved',p_note:'등록되었습니다.'},root);
 assert.equal((await call('ms_library_catalog_page',{},null)).channels.some(x=>x.id==='@requesttest'),true);
 await assert.rejects(call('ms_library_review_request',{p_id:next.id,p_decision:'rejected',p_note:'중복 처리'},root),/이미 처리/);
 // Separate registered channels exercise hide/delete approval without resetting visibility on other records.
 for(const [action,handle]of [['hide','@hide-request'],['delete','@delete-request']]){
  await call('ms_library_add_channel',{p_handle:handle,p_name:handle,p_topics:['Copilot'],p_language:'ko',p_kind:'community'},root);
  const req=await call('ms_library_submit_request',{...args,p_handle:handle,p_action:action});await call('ms_library_review_request',{p_id:req.id,p_decision:'approved'},root);
  assert.equal((await call('ms_library_catalog_page',{},null)).channels.some(x=>x.id===handle),false);
 }
 // Conflict during approval leaves request pending and creates no result email.
 const conflict=await call('ms_library_submit_request',{...args,p_handle:'@conflict'});
 await call('ms_library_add_channel',{p_handle:'@conflict',p_name:'Conflict',p_topics:['Copilot'],p_language:'ko',p_kind:'community'},root);
 await assert.rejects(call('ms_library_review_request',{p_id:conflict.id,p_decision:'approved'},root),/이미 등록/);
 assert.equal((await call('ms_library_my_requests')).items.find(x=>x.id===conflict.id).status,'pending');
 await db.exec('reset role');assert.equal((await db.query("select count(*)::int n from ms_library_private.channel_request_mail where request_id=$1 and kind='result'",[conflict.id])).rows[0].n,0);
 // Worker queue leases, authorization, bounded retries and explicit resend.
 await db.exec("create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);insert into vault.decrypted_secrets values('ms_library_request_mail_worker','test-worker');");
 await db.exec(fs.readFileSync('supabase/migrations/20261212060537_channel_request_mail_worker.sql','utf8').split('-- Production scheduler')[0]);
 await db.exec('set role authenticated');await assert.rejects(db.query("select * from public.ms_library_claim_request_mail('test-worker',gen_random_uuid())"),/permission denied/);
 await db.exec('reset role;set role service_role');await assert.rejects(db.query("select * from public.ms_library_claim_request_mail('wrong',gen_random_uuid())"),/Invalid mail worker/);
 const lease='10000000-0000-0000-0000-000000000001';const claimed=(await db.query('select * from public.ms_library_claim_request_mail($1,$2)',['test-worker',lease])).rows;assert.equal(claimed.length,5);
 const other=(await db.query('select * from public.ms_library_claim_request_mail($1,$2)',['test-worker','10000000-0000-0000-0000-000000000002'])).rows;assert.equal(other.some(x=>claimed.some(y=>y.id===x.id)),false);
 assert.equal((await db.query('select public.ms_library_finish_request_mail($1,$2,null,$3) ok',[claimed[0].id,lease,'provider-id'])).rows[0].ok,true);
 assert.equal((await db.query('select public.ms_library_finish_request_mail($1,$2,null,null) ok',[claimed[0].id,lease])).rows[0].ok,false);
 await db.exec('reset role');await db.query("update ms_library_private.channel_request_mail set attempts=8,created_at=now()-interval '2 minutes' where request_id=$1 and kind='result'",[request.id]);
 await call('ms_library_resend_request_result',{p_id:request.id},root);await assert.rejects(call('ms_library_resend_request_result',{p_id:request.id},root),/발송 대기/);
 await f.close();
});
test('mail includes rejection reason and stable idempotency key; provider failures are retryable without leaking secrets',async()=>{
 const {composeMail,deliverBatch}=await import('../supabase/functions/channel-request-mail/mail.js');
 const item={id:'mail-uuid',recipient:'applicant@example.test',kind:'result',payload:{id:'request-uuid',channel_name:'채널',handle:'@test',action:'hide',status:'rejected',review_note:'권한 확인 자료를 추가해 주세요.'}};
 assert.match(composeMail(item).text,/권한 확인 자료를 추가해 주세요/);assert.match(composeMail(item).subject,/반려/);
 const finishes=[],keys=[];assert.deepEqual(await deliverBatch([item],{send:async(_,key)=>{keys.push(key);return 'provider-id';},finish:async(...args)=>{finishes.push(args);return true;}}),{processed:1,failed:0});assert.equal(keys[0],'channel-request/mail-uuid');assert.equal(finishes[0][1],null);
 await deliverBatch([item],{send:async()=>{throw new Error('secret-provider-response');},finish:async(_,error)=>{assert.equal(error,'Delivery attempt failed');return true;}});
});
test('shorts are sourced from the selected channel tab and remain separately moderated',async()=>{
 const {parseShortsPage}=await import('../scripts/shorts-parser.mjs');const {normalizeHandle}=await import('../src/requests.js');
 assert.equal(normalizeHandle('https://www.youtube.com/@TeSt/shorts?feature=shared'),'@test');assert.throws(()=>normalizeHandle('https://evil.test/@test'));assert.throws(()=>normalizeHandle('https://youtube.com/watch?v=123'));
 const channel={id:'@test',name:'Test',handle:'@test',rank:100,topics:['Copilot'],language:'en',kind:'community'};
 const content={richGridRenderer:{contents:[{richItemRenderer:{content:{shortsLockupViewModel:{entityId:'shorts-shelf-item-abcdefghijk',overlayMetadata:{primaryText:{content:'Copilot short'}}}}}}]}};
 const data={contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,endpoint:{commandMetadata:{webCommandMetadata:{url:'/@test/shorts'}}},content}}]}}};
 const parsed=parseShortsPage('var ytInitialData = '+JSON.stringify(data)+';</script>',channel);assert.equal(parsed.length,1);assert.equal(parsed[0].format,'short');assert.match(parsed[0].url,/\/shorts\//);
 const f=await createFixture();await f.db.exec('reset role');await f.db.exec("delete from public.ms_library_videos where is_short");
 const parent=f.channels[0];await f.db.query('insert into public.ms_library_videos(id,channel_id,data) values($1,$2,$3)',[parsed[0].id,parent.id,JSON.stringify({...parsed[0],channel_id:parent.id})]);
 assert.equal((await f.call('ms_library_admin_shorts',{},root)).total,1);assert.equal((await f.call('ms_library_admin_videos',{},root)).total,300);
 await f.call('ms_library_set_video_visible',{p_id:parsed[0].id,p_visible:false},root);assert.equal((await f.call('ms_library_catalog_page',{},null)).videos.some(x=>x.id===parsed[0].id),false);
 await f.call('ms_library_set_video_visible',{p_id:parsed[0].id,p_visible:true},root);assert.equal((await f.call('ms_library_admin_shorts',{p_status:'visible'},root)).total,1);
 await f.call('ms_library_set_channel_visible',{p_id:parent.id,p_visible:false},root);assert.equal((await f.call('ms_library_admin_shorts',{p_status:'visible'},root)).total,0);assert.equal((await f.call('ms_library_admin_shorts',{p_status:'hidden'},root)).total,1);
 await f.close();
});
