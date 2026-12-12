const test=require('node:test'),assert=require('node:assert/strict');const {createFixture,root}=require('./browser-fixture.cjs');
test('daily RPCs require service credentials, preserve moderation, export slim cards and enforce detail RLS',async t=>{
 const f=await createFixture();t.after(()=>f.close());const d=f.db,c=f.channels[0];
 await assert.rejects(f.call('ms_library_daily_channels',{},root),/permission denied/);
 const since='1970-01-01T00:00:00Z';const m=await f.call('ms_library_catalog_manifest',{p_since:since},null);assert.equal(Number(m.video_count),380);
 const page=await f.call('ms_library_catalog_delta',{p_since:since},null);assert.equal('description' in page.videos[0],false);assert.equal('channel_name' in page.videos[0],false);
 await d.exec('reset role;set role service_role');const item={id:'dailytest01',channel_id:c.id,title:'Copilot daily',format:'video',thumbnail:'https://i.ytimg.com/vi/dailytest01/hqdefault.jpg',description:'Detailed text',topics:['Copilot']};
 item.id='bad';await assert.rejects(d.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([item])]),/Invalid video/);item.id='dailytest01';
 assert.equal((await d.query('select public.ms_library_daily_upsert($1) n',[JSON.stringify([item])])).rows[0].n,1);
 await f.call('ms_library_set_video_visible',{p_id:item.id,p_visible:false},root);
 await d.exec('reset role;set role service_role');await d.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...item,title:'Updated daily'}])]);
 assert.equal(await f.call('ms_library_video_detail',{p_id:item.id},null),null);
 assert.equal((await f.call('ms_library_catalog_manifest',{p_since:since},null)).excluded_videos.includes(item.id),true);
 await f.call('ms_library_set_video_visible',{p_id:item.id,p_visible:true},root);assert.equal((await f.call('ms_library_video_detail',{p_id:item.id},null)).description,'Detailed text');
 await d.exec('reset role;set role service_role');await assert.rejects(d.query('select public.ms_library_daily_channel_id($1,$2,$3,$4)',[c.id,'UC1234567890123456789012','https://evil.test/avatar',null]),/Only YouTube/);
});
test('RSS parsing preserves title/date and changed-channel collection refreshes long-form and Shorts with external art URLs',async()=>{
 const {parseFeed}=await import('../scripts/rss-parser.mjs'),{collectDaily}=await import('../scripts/daily-collector.mjs');
 const c={id:'@test',handle:'@test',url:'https://youtube.com/@test',name:'Test',youtube_id:'UC1234567890123456789012',topics:['Copilot'],rank:1,language:'en',kind:'community'};
 const xml='<feed><yt:channelId>'+c.youtube_id+'</yt:channelId><entry><yt:videoId>abcdefghijk</yt:videoId><title>Copilot &amp; Teams</title><published>2026-12-12T00:00:00Z</published><media:description>Details</media:description></entry></feed>';
 assert.equal(parseFeed(xml,c)[0].title,'Copilot & Teams');assert.throws(()=>parseFeed('<!DOCTYPE bad>'+xml,c));
 const meta={externalId:c.youtube_id,avatar:{thumbnails:[{url:'https://yt3.googleusercontent.com/avatar'}]}};
 const videoData={metadata:{channelMetadataRenderer:meta},header:{banner:{thumbnails:[{url:'https://yt3.googleusercontent.com/banner'}]}},contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,endpoint:{commandMetadata:{webCommandMetadata:{url:'/@test/videos'}}},content:{richGridRenderer:{contents:[{videoRenderer:{videoId:'longform001',title:{simpleText:'Long form'}}}]}}}}]}}};
 const shortData={contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,endpoint:{commandMetadata:{webCommandMetadata:{url:'/@test/shorts'}}},content:{shortsLockupViewModel:{entityId:'shorts-shelf-item-abcdefghijk',overlayMetadata:{primaryText:{content:'Short'}}}}}}]}}};
 const urls=[];const fetchImpl=async url=>{urls.push(url);return {ok:true,status:200,headers:new Headers(),text:async()=>url.includes('feeds/')?xml:'var ytInitialData = '+JSON.stringify(url.includes('/shorts')?shortData:videoData)+';</script>'};};
 const result=await collectDaily({channels:[c],fetchImpl});assert.equal(result.report.failed_channels,0);assert.equal(result.items.find(x=>x.id==='abcdefghijk').format,'short');assert.equal(result.items.some(x=>x.id==='longform001'),true);assert.equal(result.profiles[0].banner_url,'https://yt3.googleusercontent.com/banner');assert.equal(urls.some(x=>x.includes('/videos?')),true);assert.equal(urls.some(x=>x.includes('/shorts?')),true);
 const badFeed=async(url,args)=>url.includes('feeds/')?{ok:false,status:503}:fetchImpl(url,args);const fallback=await collectDaily({channels:[c],fetchImpl:badFeed});assert.equal(fallback.report.failed_channels,0);assert.equal(fallback.report.channels[0].rss_fallback,true);
});
test('workflow OIDC verifies signatures and immutable repository, branch, audience, workflow and expiry',async()=>{
 const {verifyWorkflow,audience}=await import('../supabase/functions/library-daily-sync/oidc.js');
 const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'test',use:'sig'};const now=Math.floor(Date.now()/1000);
 const claims={iss:'https://token.actions.githubusercontent.com',aud:audience,repository_id:'1486790709',repository_owner_id:'290883013',repository:'kyungso7/ignite-2026-learning-hub',ref:'refs/heads/main',workflow_ref:'kyungso7/ignite-2026-learning-hub/.github/workflows/channel-library-daily.yml@refs/heads/main',event_name:'schedule',run_id:'123',iat:now,exp:now+300};
 const sign=async p=>{const input=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url');return input+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(input))).toString('base64url');};const options={fetchKeys:async()=>[jwk]};assert.equal((await verifyWorkflow(await sign(claims),options)).run_id,'123');
 for(const patch of [{repository_id:'1'},{ref:'refs/heads/other'},{aud:'evil'},{exp:now-60},{workflow_ref:'evil'},{event_name:'pull_request'}])await assert.rejects(verifyWorkflow(await sign({...claims,...patch}),options));
 const token=await sign(claims);await assert.rejects(verifyWorkflow(token.slice(0,-20)+'AAAAAAAAAAAAAAAAAAAA',options),/signature/);
});
test('bilingual titles are stored without losing the original and invalidated when the original changes',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db,c=f.channels.find(c=>c.language==='en');await db.exec('reset role;set role service_role');const item={id:'bilingual01',channel_id:c.id,title:'Build a Copilot agent',format:'video',thumbnail:'https://i.ytimg.com/vi/bilingual01/hqdefault.jpg'};
 await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([item])]);const translated={id:item.id,title_original:item.title,title_ko:'코파일럿 에이전트 만들기'};await db.query('select public.ms_library_save_translations($1)',[JSON.stringify([translated])]);
 const row=(await db.query('select title_original,title_ko from public.ms_library_videos where id=$1',[item.id])).rows[0];assert.equal(row.title_original,item.title);assert.equal(row.title_ko,translated.title_ko);
 await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...item,title:'A new title'}])]);assert.equal((await db.query('select title_ko from public.ms_library_videos where id=$1',[item.id])).rows[0].title_ko,null);assert.equal((await db.query('select public.ms_library_save_translations($1) n',[JSON.stringify([translated])])).rows[0].n,0);
 await assert.rejects(f.call('ms_library_save_translations',{p_items:[translated]},root),/permission denied/);
 const {searchItems,videoTitle}=await import('../src/catalog.js');const v={...item,...translated,topics:['Copilot'],language:'en'};
 for(const query of ['코파일럿','Copilot','COPILOT agent','코파일럿 agent','코파일럿에이전트','만들기'])assert.equal(searchItems([v],{query}).length,1,query);
 assert.equal(videoTitle(v),'코파일럿 에이전트 만들기 (Build a Copilot agent)');
 const {translateTitles}=await import('../scripts/title-translator.mjs');let saved=[];const summary=await translateTitles([{id:item.id,title:item.title}],{pause:async()=>{},fetchImpl:async()=>({ok:true,json:async()=>[translated.title_ko]}),save:async rows=>saved.push(...rows)});assert.equal(summary.translated,1);assert.equal(saved[0].title_original,item.title);
 const failed=await translateTitles([{id:item.id,title:item.title}],{pause:async()=>{},fetchImpl:async()=>({ok:true,json:async()=>[]})});assert.equal(failed.translated,0);assert.equal(failed.failed,1);
});
test('video soft deletion requires admin permission and daily sync does not restore deleted records',async t=>{
 const f=await createFixture();t.after(()=>f.close());const v=f.videos[0];await assert.rejects(f.call('ms_library_set_video_deleted',{p_id:v.id,p_deleted:true},null),/permission denied/);
 await f.call('ms_library_set_video_deleted',{p_id:v.id,p_deleted:true},root);assert.equal(await f.call('ms_library_video_detail',{p_id:v.id},null),null);assert.equal((await f.call('ms_library_catalog_manifest',{p_since:'1970-01-01T00:00:00Z'},null)).excluded_videos.includes(v.id),true);
 await f.db.exec('reset role;set role service_role');await f.db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...v,format:'video',thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg'}])]);const exported=(await f.db.query("select public.ms_library_catalog_delta('1970-01-01T00:00:00Z') as data")).rows[0].data;assert.equal(exported.videos.some(x=>x.id===v.id),false);
 await f.call('ms_library_set_video_deleted',{p_id:v.id,p_deleted:false},root);assert.notEqual(await f.call('ms_library_video_detail',{p_id:v.id},null),null);
});
test('bulk metadata changes bump the public catalog version once per transaction',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db;await db.exec('reset role');const before=(await db.query('select revision from ms_library_private.catalog_clock')).rows[0].revision;
 const batch=f.videos.slice(0,250).map(v=>({...v,format:'video',thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg'}));await db.exec('set role service_role');await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify(batch)]);await db.exec('reset role');const after=(await db.query('select revision from ms_library_private.catalog_clock')).rows[0].revision;assert.equal(Number(after)-Number(before),1);
});
test('sync HTTP responses accept void/204 RPC results without failing after a successful save',async()=>{
 const {readSyncJson}=await import('../scripts/sync-http.mjs');assert.equal(await readSyncJson(new Response(null,{status:204})),null);assert.equal(await readSyncJson(new Response('')),null);assert.equal(await readSyncJson(new Response('250')),250);assert.deepEqual(await readSyncJson(new Response('{"items":[]}')),{items:[]});
});

test('Korean collection requests Korean pages, keeps Korean titles over RSS English and repairs older localized titles',async()=>{
 const {collectDaily}=await import('../scripts/daily-collector.mjs');
 const c={id:'@ko',handle:'@ko',url:'https://youtube.com/@ko',youtube_id:'UC1234567890123456789012',topics:['Copilot'],language:'ko',avatar_url:'https://yt3.googleusercontent.com/logo'};
 const item={id:'koriginal01',channel_id:c.id,title:'기존 한국어 제목',format:'video',thumbnail:'https://i.ytimg.com/vi/koriginal01/hqdefault.jpg'};
 const old={...item,id:'oldlocal001',title:'English localized title'};
 const xml='<feed><yt:channelId>'+c.youtube_id+'</yt:channelId><entry><yt:videoId>koriginal01</yt:videoId><title>RSS English localized title</title></entry></feed>';
 const data={metadata:{channelMetadataRenderer:{externalId:c.youtube_id}},contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,endpoint:{commandMetadata:{webCommandMetadata:{url:'/@ko/videos'}}},content:{videoRenderer:{videoId:item.id,title:{simpleText:'새 한국어 원제목'}}}}}]}}};
 const shorts={contents:{twoColumnBrowseResultsRenderer:{tabs:[]}}};const requests=[];
 const fetchImpl=async(url,options)=>{requests.push({url,headers:options.headers});return {ok:true,status:200,headers:new Headers(),text:async()=>url.includes('feeds/')?xml:url.includes('oembed')?JSON.stringify({title:'이전 영상의 한국어 원제목'}):'var ytInitialData = '+JSON.stringify(url.includes('/shorts')?shorts:data)+';</script>'};};
 const r=await collectDaily({channels:[c],known:new Map([[item.id,item],[old.id,old]]),fetchImpl});
 assert.equal(r.report.failed_channels,0);assert.equal(r.items.find(v=>v.id===item.id).title,'새 한국어 원제목');assert.equal(r.items.find(v=>v.id===old.id).title,'이전 영상의 한국어 원제목');
 assert.equal(requests.every(r=>r.headers['Accept-Language'].startsWith('ko')),true);assert.equal(requests.filter(r=>/\/(videos|shorts)\?/.test(r.url)).every(r=>r.url.endsWith('hl=ko')),true);
 assert.equal(r.state[c.id].title_locale,'source-title-v2:ko');
 data.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.videoRenderer.title.simpleText='Localized English again';
 const second=await collectDaily({channels:[c],known:new Map([[item.id,item]]),fetchImpl});assert.equal(second.items.find(v=>v.id===item.id).title,item.title);
});

test('daily SQL protects Korean originals and translates English titles on Korean channels too',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db,c=f.channels.find(c=>c.language==='ko');await db.exec('reset role;set role service_role');
 const v={id:'koprotect01',channel_id:c.id,title:'한국어 원제목 유지',format:'video',thumbnail:'https://i.ytimg.com/vi/koprotect01/hqdefault.jpg'};
 await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([v])]);await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...v,title:'Localized English title'}])]);
 assert.equal((await db.query('select title_original from public.ms_library_videos where id=$1',[v.id])).rows[0].title_original,v.title);
 const e={...v,id:'koenglish01',title:'Build an agent in Copilot'};await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([e])]);
 const candidates=(await db.query('select public.ms_library_translation_candidates() as data')).rows[0].data;assert.equal(candidates.some(x=>x.id===e.id),true);assert.equal(candidates.some(x=>x.id===v.id),false);
 const {videoTitle}=await import('../src/catalog.js');assert.equal(videoTitle({...v,title_ko:'Unwanted translation'}),v.title);
});
