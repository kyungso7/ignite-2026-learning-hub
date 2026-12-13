const fs=require('node:fs');const path=require('node:path');const {PGlite}=require('@electric-sql/pglite');
const root='00000000-0000-0000-0000-000000000001',member='00000000-0000-0000-0000-000000000002';
async function createFixture(){
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;grant usage on schema auth to authenticated;
 insert into auth.users(id,email,email_confirmed_at) values('${root}','kyoungsoo@futureworkers.club',now()),('${member}','member@example.test',now());`);
 await db.exec(fs.readFileSync('supabase/migrations/20261212_channel_library.sql','utf8'));
 const channels=JSON.parse(fs.readFileSync('data/channels.json','utf8')),videos=JSON.parse(fs.readFileSync('data/videos.json','utf8')).slice(0,300);
 await db.query(`insert into public.ms_library_channels(id,data) select x->>'id',x from jsonb_array_elements($1::jsonb) x`,[JSON.stringify(channels)]);
 await db.query(`insert into public.ms_library_videos(id,channel_id,data) select x->>'id',x->>'channel_id',x from jsonb_array_elements($1::jsonb) x`,[JSON.stringify(videos)]);
 await db.exec(fs.readFileSync('supabase/migrations/20261212052522_channel_library_admin.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212055100_channel_visibility.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212060350_channel_requests.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212061336_shorts_library.sql','utf8'));
 const shortsFile='data/shorts.json';const shorts=fs.existsSync(shortsFile)?JSON.parse(fs.readFileSync(shortsFile,'utf8')).slice(0,80):[];
 for(const v of shorts)await db.query('insert into public.ms_library_videos(id,channel_id,data) values($1,$2,$3) on conflict(id) do update set data=excluded.data',[v.id,v.channel_id,JSON.stringify(v)]);
 await db.exec(fs.readFileSync('supabase/migrations/20261212063600_daily_sync_and_catalog_cache.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212065739_preserve_daily_video_descriptions.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212070556_bilingual_video_titles.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212072831_inline_catalog_moderation.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212075456_optimize_catalog_clock_batches.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212083344_safe_catalog_clock_update.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212090713_preserve_korean_source_titles.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212091651_video_description_hashtags.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212092304_full_video_description_detail.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212132727_multilingual_catalog_filters.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261213072850_verified_email_favorites.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261213075414_fast_catalog_bootstrap.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261213081659_personalized_video_recommendations.sql','utf8'));
 let queue=Promise.resolve();
 const call=(name,args,uid)=>{const work=queue.then(async()=>{await db.exec(`reset role;set role ${uid?'authenticated':'anon'}`);await db.query(`select set_config('test.uid',$1,false)`,[uid||'']);if(!/^ms_library_[a-z_]+$/.test(name))throw new Error('Invalid RPC');const entries=Object.entries(args);for(const [k]of entries)if(!/^p_[a-z_]+$/.test(k))throw new Error('Invalid RPC argument');const sql=`select public.${name}(${entries.map(([k],i)=>`${k} => $${i+1}`).join(',')}) as value`;return (await db.query(sql,entries.map(([,v])=>v))).rows[0].value;});queue=work.catch(()=>{});return work;};
 const stateOperation=(operation,body,uid)=>{const work=queue.then(async()=>{await db.exec(`reset role;set role ${uid?'authenticated':'anon'}`);await db.query("select set_config('test.uid',$1,false)",[uid||'']);if(operation==='select')return (await db.query('select item_key,saved,completed,notes from public.ms_library_state where user_id=$1 order by item_key limit 1000 offset $2',[body.user_id,body.offset||0])).rows;if(operation!=='upsert')throw Error('Invalid state operation');const r=body.row;await db.query('insert into public.ms_library_state(user_id,item_key,saved,completed,notes) values($1,$2,$3,$4,$5) on conflict(user_id,item_key) do update set saved=excluded.saved,completed=excluded.completed,notes=excluded.notes',[r.user_id,r.item_key,r.saved,r.completed,r.notes]);return null;});queue=work.catch(()=>{});return work;};
 return {db,call,stateOperation,channels,videos,shorts,close:()=>db.close()};
}
async function mountFixture(page,fixture,uid=null,options={}){
 const context={uid};const filesRoot=path.resolve('dist');
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='fixture.supabase.test'){
   if(url.pathname==='/signout'){context.uid=null;return route.fulfill({json:{}});}
   if(url.pathname==='/signin'){context.uid=member;return route.fulfill({json:{id:member,email:'member@example.test',email_confirmed_at:new Date().toISOString()}});}
   if(url.pathname==='/state'){try{const body=route.request().postDataJSON();return route.fulfill({json:await fixture.stateOperation(body.operation,body,context.uid)});}catch(e){return route.fulfill({status:403,json:{message:e.message,code:e.code}});}}
   try{const name=url.pathname.split('/').pop();const data=await fixture.call(name,route.request().postDataJSON()||{},context.uid);return route.fulfill({json:data??null});}
   catch(e){return route.fulfill({status:403,json:{message:e.message,code:e.code||'P0001'}});}
  }
  if(url.hostname!=='channel-library.test')return route.abort();
  if(url.pathname==='/config.json')return route.fulfill({json:{url:'https://fixture.supabase.test',key:'fixture-publishable-key'}});
  if(url.pathname==='/catalog-cache.json')return route.fulfill({json:{schema:1,snapshot_at:'1970-01-01T00:00:00Z',channels:[],video_files:[],meta:{}}});
  if(url.pathname==='/vendor/supabase.js'){
   const profile=context.uid?{id:context.uid,email:context.uid===root?'kyoungsoo@futureworkers.club':'member@example.test',email_confirmed_at:options.emailVerified===false?null:new Date().toISOString()}:null;
   return route.fulfill({contentType:'text/javascript',body:`window.supabase={createClient:()=>{let user=${JSON.stringify(profile)};const state=async body=>{const r=await fetch('https://fixture.supabase.test/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),data=await r.json();return r.ok?{data,status:r.status}:{error:data,status:r.status};};return {auth:{getUser:async()=>({data:{user}}),onAuthStateChange:()=>{},signInWithOtp:async()=>({error:null}),verifyOtp:async()=>{user=await fetch('https://fixture.supabase.test/signin',{method:'POST'}).then(r=>r.json());return {data:{user},error:null};},signOut:async()=>{user=null;await fetch('https://fixture.supabase.test/signout');return {}; }},rpc:async(name,args={})=>{const r=await fetch('https://fixture.supabase.test/rest/v1/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});const data=await r.json();return r.ok?{data}:{error:data};},from:()=>({select(){return this},eq(k,v){this.user_id=v;return this},order(){return this},range(from){return state({operation:'select',user_id:this.user_id,offset:from})},upsert(row){return state({operation:'upsert',row})}})}}};`});
  }
  const file=path.join(filesRoot,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname));if(!fs.existsSync(file))return route.fulfill({status:404,body:''});const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg'};return route.fulfill({contentType:mime[path.extname(file)]||'text/plain',body:fs.readFileSync(file)});
 });
 return context;
}
module.exports={createFixture,mountFixture,root,member};

