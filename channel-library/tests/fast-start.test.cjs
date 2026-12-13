const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture,root}=require('./browser-fixture.cjs');
test('bootstrap first load needs no full shards and preserves current moderation and per-channel totals',async t=>{
 const f=await createFixture();t.after(()=>f.close());const {loadLiveCatalog}=await import('../src/live-catalog.js'),{writeCatalogCache}=await import('../scripts/cache-files.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'library-fast-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const baseline=await f.call('ms_library_catalog_delta',{p_since:'1970-01-01'},null),since=(await f.db.query('select clock_timestamp() as t')).rows[0].t;
 const snapshot=writeCatalogCache(dir,{...baseline,snapshot_at:since});assert.equal(snapshot.schema,2);assert.equal(snapshot.preview_videos.length,144);assert.equal(snapshot.meta.video_count,380);assert.equal(snapshot.channels.reduce((n,c)=>n+c.video_count,0),380);assert.ok(snapshot.preview_videos.every(v=>!Object.hasOwn(v,'description')));
 const hidden=snapshot.preview_videos.find(v=>v.format!=='short'),deleted=snapshot.preview_videos.find(v=>v.id!==hidden.id&&v.channel_id===hidden.channel_id),hiddenChannel=snapshot.preview_videos.find(v=>v.channel_id!==hidden.channel_id).channel_id;
 await f.call('ms_library_set_video_visible',{p_id:hidden.id,p_visible:false},root);await f.call('ms_library_set_video_deleted',{p_id:deleted.id,p_deleted:true},root);await f.call('ms_library_set_channel_visible',{p_id:hiddenChannel,p_visible:false},root);
 const calls=[],client={rpc:async(name,args)=>{calls.push(name);return {data:await f.call(name,args,null)};}};
 const initial=await loadLiveCatalog(client,{}, {initial:true,snapshot,fetcher:()=>{throw Error('First paint must not download full shards');}});
 assert.deepEqual(calls,['ms_library_channel_state']);assert.equal(initial.partial,true);assert.equal(initial.channels.some(c=>c.id===hiddenChannel),false);assert.ok(initial.videos.every(v=>![hidden.id,deleted.id].includes(v.id)&&v.channel_id!==hiddenChannel));
 assert.equal(initial.channels.find(c=>c.id===hidden.channel_id).video_count,snapshot.channels.find(c=>c.id===hidden.channel_id).video_count-2);assert.equal(initial.meta.longform_count+initial.meta.shorts_count,initial.meta.video_count);
 const full=await loadLiveCatalog(client,{}, {snapshot,fetcher:async p=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(dir,p.replace(/^\.\//,'')),'utf8'))})});assert.equal(full.partial,false);assert.equal(full.videos.length,initial.meta.video_count);assert.equal(full.channels.find(c=>c.id===hidden.channel_id).video_count,initial.channels.find(c=>c.id===hidden.channel_id).video_count);
 await assert.rejects(loadLiveCatalog({rpc:async()=>({error:Error('Offline')})},{},{initial:true,snapshot}),/Offline/);
});
