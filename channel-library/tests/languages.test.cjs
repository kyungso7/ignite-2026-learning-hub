const test=require('node:test'),assert=require('node:assert/strict');const {createFixture,root,member}=require('./browser-fixture.cjs');
test('language normalization and names separate English, Japanese, other languages and unknown',async()=>{
 const {normalizeLanguage,languageName,languageOptions}=await import('../src/languages.js');
 assert.equal(normalizeLanguage('en-US'),'en');assert.equal(normalizeLanguage('jpn'),'ja');assert.equal(normalizeLanguage('invalid!'),'und');assert.equal(languageName('ja'),'일본어');assert.equal(languageName('en'),'영어');assert.equal(languageName('es'),'스페인어');assert.equal(languageName('und'),'언어 미확인');
 assert.deepEqual(languageOptions([{language:'es'},{language:'ja'},{language:'th'}]).map(x=>x.code).slice(0,3),['ko','en','ja']);
 const {detectLanguage}=await import('../scripts/detect-language.mjs');assert.deepEqual(detectLanguage({defaultAudioLanguage:'ja-JP',defaultLanguage:'en',description:'English localization'}),{language:'ja',language_source:'youtube-audio'});
 assert.equal(detectLanguage({defaultLanguage:'es-ES'}).language,'es');assert.equal(detectLanguage({description:'このチャンネルでは毎日便利なパソコンの使い方をわかりやすく解説しています。'}).language,'ja');assert.equal(detectLanguage({title:'Copilot'}).language,'und');
 const {searchItems}=await import('../src/catalog.js');const items=[{title:'Japanese',language:'ja',topics:[]},{title:'English',language:'en',topics:[]},{name:'Mixed channel',language:'mul',languages:['en','es'],topics:[]}];assert.equal(searchItems(items,{language:'ja'}).length,1);assert.equal(searchItems(items,{language:'es'}).length,1);assert.equal(searchItems(items,{language:'en'}).length,2);
});
test('metadata language survives daily refresh, updates channel filters, and accepts Japanese administration and requests',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db,v=f.videos[0];await db.exec('reset role;set role service_role');
 await db.query('select public.ms_library_save_metadata($1)',[JSON.stringify([{id:v.id,title_original:v.title,description:'Japanese lesson #Copilot',hashtags:['Copilot'],language:'ja',language_source:'youtube-audio'}])]);
 await db.query('select public.ms_library_daily_upsert($1)',[JSON.stringify([{...v,language:'en',format:'video',thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg'}])]);assert.equal((await db.query('select data from public.ms_library_videos where id=$1',[v.id])).rows[0].data.language,'ja');
 await db.query('select public.ms_library_refresh_channel_languages()');assert.equal((await db.query('select data from public.ms_library_channels where id=$1',[v.channel_id])).rows[0].data.language,'ja');
 await assert.rejects(f.call('ms_library_refresh_channel_languages',{},root),/permission denied/);
 await f.call('ms_library_add_channel',{p_handle:'@JapaneseNew',p_name:'Japanese channel',p_topics:['Copilot'],p_language:'ja',p_kind:'community',p_description:'Test'},root);
 const req=await f.call('ms_library_submit_request',{p_handle:'@SpanishNew',p_name:'Spanish channel',p_action:'add',p_topics:['Copilot'],p_language:'es',p_description:'Test',p_reason:'Owned channel',p_ownership:true},member);assert.equal(req.status,'pending');
});
