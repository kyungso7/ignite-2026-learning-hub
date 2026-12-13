const test=require('node:test'),assert=require('node:assert/strict');const {createFixture,member}=require('./browser-fixture.cjs');
test('favorite identity requires a verified email and rejects anonymous sessions',async()=>{
 const {hasVerifiedEmail}=await import('../src/auth.js');const verified={id:'member',email:'member@example.test',email_confirmed_at:'2026-12-13T00:00:00Z'};assert.equal(hasVerifiedEmail(verified),true);for(const u of [null,{}, {...verified,email:null},{...verified,email_confirmed_at:null},{...verified,is_anonymous:true}])assert.equal(hasVerifiedEmail(u),false);
});
test('RLS permits only email-verified owners to create or enable favorites',async t=>{
 const f=await createFixture();t.after(()=>f.close());const db=f.db,unverified='00000000-0000-0000-0000-000000000003',anonymous='00000000-0000-0000-0000-000000000004';await db.exec('reset role');await db.query("insert into auth.users(id,email,email_confirmed_at,is_anonymous) values($1,'unverified@example.test',null,false),($2,'anonymous@example.test',now(),true)",[unverified,anonymous]);
 const row=uid=>({user_id:uid,item_key:'channel:@favorite',saved:true,completed:false,notes:''});
 await assert.rejects(f.stateOperation('upsert',{row:row(member)},null),/permission denied/);
 for(const uid of [unverified,anonymous]){await assert.rejects(f.stateOperation('upsert',{row:row(uid)},uid),/row-level security/);await f.stateOperation('upsert',{row:{...row(uid),saved:false,notes:'Note remains usable'}},uid);await assert.rejects(f.stateOperation('upsert',{row:row(uid)},uid),/row-level security/);}
 await f.stateOperation('upsert',{row:row(member)},member);assert.equal((await f.stateOperation('select',{user_id:member},member))[0].saved,true);await assert.rejects(f.stateOperation('upsert',{row:row(member)},unverified),/row-level security/);
 await db.exec('reset role');await db.query('update auth.users set email_confirmed_at=null where id=$1',[member]);await assert.rejects(f.stateOperation('upsert',{row:{...row(member),item_key:'video:favorite001'}},member),/row-level security/);
});
