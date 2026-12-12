const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');
if(process.argv[2]==='--shorts-batch'){
 const index=Number(process.argv[3]);if(!Number.isSafeInteger(index)||index<0)throw new Error('Invalid snapshot batch');
 const file=`data/shorts-${String(index).padStart(3,'0')}.json`;
 process.stdout.write(JSON.stringify([{path:'channels/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,'dist',file),'utf8')}]));return;
}
const sources=['.gitignore','.env.example','README.md','package.json','package-lock.json','config.public.json','index.html','favicon.svg','src/app.js','src/admin.js','src/admin.css','src/requests.js','src/requests.css','src/live-catalog.js','src/catalog.js','src/styles.css','scripts/build.cjs','scripts/serve.cjs','scripts/extract-subscriptions.cjs','scripts/prepare-data.mjs','scripts/collect-public-videos.mjs','scripts/finalize-data.mjs','scripts/sync-youtube.mjs','scripts/restore-snapshot.cjs','scripts/check-admin-live.mjs','tests/catalog.test.cjs','tests/admin.test.cjs','tests/browser.cjs','tests/browser-fixture.cjs','tests/admin-browser.cjs','supabase/migrations/20261212_channel_library.sql','supabase/migrations/20261212052522_channel_library_admin.sql'];
sources.push('supabase/migrations/20261212055100_channel_visibility.sql');
sources.push('supabase/migrations/20261212060350_channel_requests.sql','supabase/migrations/20261212060537_channel_request_mail_worker.sql','supabase/functions/channel-request-mail/index.ts','supabase/functions/channel-request-mail/mail.js','tests/requests.test.cjs','tests/requests-browser.cjs','scripts/prepare-upload.cjs');
sources.push('supabase/migrations/20261212061336_shorts_library.sql','scripts/shorts-parser.mjs','scripts/collect-public-shorts.mjs');
sources.push('scripts/shorts-upload.cjs');
const deployed=['index.html','favicon.svg','src/app.js','src/admin.js','src/admin.css','src/requests.js','src/requests.css','src/live-catalog.js','src/catalog.js','src/styles.css','config.json','catalog-meta.json','.nojekyll'];
const entries=[];
deployed.push('catalog.json','shorts-collection-report.json');
for(const file of sources)entries.push({path:'channel-library/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,file),'utf8')});
for(const file of deployed)entries.push({path:'channels/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,'dist',file),'utf8')});
process.stdout.write(JSON.stringify(entries));
