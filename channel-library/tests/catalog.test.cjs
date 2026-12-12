const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('catalog has valid unique channel and video relationships',()=>{
 const channels=JSON.parse(fs.readFileSync('data/channels.json','utf8'));const videos=JSON.parse(fs.readFileSync('data/videos.json','utf8'));
 const ids=new Set(channels.map(c=>c.id));assert.equal(ids.size,channels.length);assert.equal(new Set(videos.map(v=>v.id)).size,videos.length);
 for(const v of videos){assert.match(v.id,/^[\w-]{11}$/);assert.ok(ids.has(v.channel_id));assert.ok(v.title);assert.ok(v.topics.length);assert.match(v.url,/^https:\/\/www.youtube.com\/watch\?v=[\w-]{11}$/);}
});
test('search combines words, product, language and channel filters',async()=>{
 const {searchItems,sortItems}=await import('../src/catalog.js');const rows=[{key:'video:1',title:'Microsoft Copilot Studio',topics:['Copilot','Power Platform'],language:'en',kind:'official',channel_handle:'@MS',published_at:'2026-12-11'},{key:'video:2',title:'Copilot 활용',topics:['Copilot'],language:'ko',kind:'community',channel_handle:'@KR',published_at:'2026-12-12'}];
 assert.equal(searchItems(rows,{query:'MICROSOFT studio',topic:'Copilot',kind:'official'}).length,1);assert.equal(searchItems(rows,{query:'Copilot',language:'ko'})[0].key,'video:2');assert.equal(searchItems(rows,{channel:'@none'}).length,0);assert.equal(searchItems(rows,{savedOnly:true,saved:{'video:2':true}}).length,1);assert.equal(sortItems(rows,'newest')[0].key,'video:2');
});
test('private state is isolated by PostgreSQL row level security',async()=>{
 const {PGlite}=require('@electric-sql/pglite');const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;grant usage on schema auth to authenticated;insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');`);
 await db.exec(fs.readFileSync('supabase/migrations/20261212_channel_library.sql','utf8'));
 await db.exec(`set role anon;`);await assert.rejects(db.query('select * from public.ms_library_state'),/permission denied/);await assert.rejects(db.query(`insert into public.ms_library_channels values ('x','{}')`),/permission denied/);await db.query('select * from public.ms_library_channels');
 await db.exec(`set role authenticated; select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);`);
 await db.query(`insert into public.ms_library_state(user_id,item_key,saved) values ('00000000-0000-0000-0000-000000000001','channel:@test',true)`);
 await assert.rejects(db.query(`insert into public.ms_library_state(user_id,item_key) values ('00000000-0000-0000-0000-000000000002','channel:@spoof')`),/row-level security/);
 await db.exec(`select set_config('test.uid','00000000-0000-0000-0000-000000000002',false);`);assert.equal((await db.query('select * from public.ms_library_state')).rows.length,0);
 assert.equal((await db.query(`update public.ms_library_state set notes='overwrite' returning *`)).rows.length,0);
 await db.close();
});
