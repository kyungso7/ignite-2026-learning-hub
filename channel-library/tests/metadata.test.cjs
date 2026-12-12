const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture,root}=require('./browser-fixture.cjs');
test('official metadata API batches known IDs with 1 request, minimal fields, and no credential logging',async()=>{
 const {fetchMetadataBatch}=await import('../scripts/video-metadata.mjs');const items=[{id:'abcdefghijk',title:'Original'},{id:'missing0001',title:'Missing'}];let calls=0;
 const r=await fetchMetadataBatch(items,{apiKey:'test-secret',fetchImpl:async url=>{calls++;const u=new URL(url);assert.equal(u.pathname,'/youtube/v3/videos');assert.equal(u.searchParams.get('id'),items.map(x=>x.id).join(','));assert.equal(u.searchParams.get('fields'),'items(id,snippet(title,description,defaultAudioLanguage,defaultLanguage))');return new Response(JSON.stringify({items:[{id:items[0].id,snippet:{description:'Full description #공식태그 #Copilot'}}]}));}});
 assert.equal(calls,1);assert.deepEqual(r.rows[0].hashtags,['공식태그','Copilot']);assert.equal(r.rows[0].title_original,'Original');assert.deepEqual(r.missing,['missing0001']);
 await assert.rejects(fetchMetadataBatch(items,{apiKey:'test-secret',fetchImpl:async()=>new Response(JSON.stringify({error:{errors:[{reason:'quotaExceeded'}]}}),{status:403})}),e=>e.message.includes('quotaExceeded')&&!e.message.includes('test-secret'));
});
test('extract every Unicode description hashtag, deduplicate case, and ignore URL fragments',async()=>{
 const {extractHashtags,fetchVideoMetadata}=await import('../scripts/video-metadata.mjs');
 const description='Full text '.repeat(350)+'\n#Copilot #협동상사 #POWER_APPS, #Copilot #AI2026\nhttps://example.com/#not_a_tag #日本語';
 assert.deepEqual(extractHashtags(description),['Copilot','협동상사','POWER_APPS','AI2026','日本語']);
 const id='hashtag0001',details={videoId:id,shortDescription:description};
 const value=await fetchVideoMetadata({id,title:'Original',language:'ko'},{fetchImpl:async(url,args)=>{assert.match(url,/hl=ko/);assert.match(args.headers['Accept-Language'],/^ko/);return new Response('html var ytInitialPlayerResponse = '+JSON.stringify({videoDetails:details})+'; more HTML');}});
 assert.equal(value.description,description);assert.equal(value.hashtags.includes('협동상사'),true);
 await assert.rejects(fetchVideoMetadata({id,title:'Original'},{fetchImpl:async()=>new Response('var ytInitialPlayerResponse = '+JSON.stringify({videoDetails:{...details,videoId:'wrongvideo1'}})+';')}),/unavailable/);
 const data={currentVideoEndpoint:{watchEndpoint:{videoId:id}},contents:{twoColumnWatchNextResults:{results:{results:{contents:[{videoSecondaryInfoRenderer:{attributedDescription:{content:description}}}]}}}}};
 const fallback=await fetchVideoMetadata({id,title:'Original'},{fetchImpl:async()=>new Response('var ytInitialPlayerResponse = {"playabilityStatus":{"status":"LOGIN_REQUIRED"}}; var ytInitialData = '+JSON.stringify(data)+';')});assert.deepEqual(fallback.hashtags,value.hashtags);assert.equal(fallback.description,description);
});
test('description jobs preserve originals and moderation, export tags without full text, and resume stale or failed records',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db,v=f.videos[0];
 await assert.rejects(f.call('ms_library_metadata_candidates',{p_shard:0},root),/permission denied/);
 await db.exec('reset role;set role service_role');
 const description='한국어 설명 '.repeat(400)+' #설명끝태그 #CopilotConnectors';
 const row={id:v.id,title_original:v.title,description,hashtags:['설명끝태그','CopilotConnectors'],language:'ko',language_source:'youtube-audio'};
 assert.equal((await db.query('select public.ms_library_save_metadata($1) n',[JSON.stringify([row])])).rows[0].n,1);
 assert.equal((await db.query('select public.ms_library_save_metadata($1) n',[JSON.stringify([{...row,title_original:'stale',hashtags:[]}])])).rows[0].n,0);
 await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...v,format:'video',thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg',description:'Truncated snippet'}])]);
 assert.equal((await db.query('select data from public.ms_library_videos where id=$1',[v.id])).rows[0].data.description,description);
 const exported=(await db.query("select public.ms_library_catalog_delta('1970-01-01') d")).rows[0].d.videos.find(x=>x.id===v.id);assert.deepEqual(exported.hashtags,row.hashtags);assert.equal('description' in exported,false);
 const seen=[];for(let shard=0;shard<4;shard++){const candidates=(await db.query('select public.ms_library_metadata_candidates($1) d',[shard])).rows[0].d;seen.push(...candidates.map(x=>x.id));}
 assert.equal(new Set(seen).size,seen.length);assert.equal(seen.includes(v.id),false);
 await db.query('select public.ms_library_metadata_errors($1)',[JSON.stringify([v.id])]);assert.deepEqual((await db.query('select data from public.ms_library_videos where id=$1',[v.id])).rows[0].data.hashtags,row.hashtags);
 await f.call('ms_library_set_video_visible',{p_id:v.id,p_visible:false},root);await db.exec('reset role;set role service_role');await db.query('select public.ms_library_save_metadata($1)',[JSON.stringify([row])]);assert.equal(await f.call('ms_library_video_detail',{p_id:v.id},null),null);
 const {searchItems}=await import('../src/catalog.js');const item={title:'Unrelated title',topics:[],hashtags:row.hashtags};for(const query of ['#설명끝태그','설명끝태그','#copilotconnectors','COPILOTCONNECTORS'])assert.equal(searchItems([item],{query}).length,1);
});
test('metadata writes during loading keep latest moderation exclusions and retry incomplete catalogs',async()=>{
 const {loadLiveCatalog}=await import('../src/live-catalog.js');const snapshot={schema:1,snapshot_at:'2026-01-01T00:00:00Z',channels:[{id:'@a',handle:'@a',topics:[],name:'A'}],video_files:['cache/cards-aaaaaaaaaaaa-000.json']};
 const v={id:'abcdefghijk',channel_id:'@a',title:'Original',topics:[]};const fetcher=async p=>({ok:true,json:async()=>p.includes('catalog-cache')?snapshot:[v]});let call=0;
 const client={rpc:async name=>({data:name.endsWith('_delta')?{channels:[],videos:[{...v,hashtags:['새태그']}]}:{version:String(call++),changed_count:1,changed_channels:0,excluded_channels:[],excluded_videos:call%2===0?[v.id]:[],video_count:call%2===0?0:1,channel_count:1}})};
 assert.equal((await loadLiveCatalog(client,{}, {fetcher})).videos.length,0);
 const incomplete={rpc:async name=>({data:name.endsWith('_delta')?{channels:[],videos:[]}:{version:String(call++),changed_count:1,changed_channels:0,excluded_channels:[],excluded_videos:[],video_count:2,channel_count:1}})};
 await assert.rejects(loadLiveCatalog(incomplete,{}, {fetcher}),/변경 중/);
});
