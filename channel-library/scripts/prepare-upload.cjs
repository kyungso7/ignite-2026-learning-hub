const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');
if(process.argv[2]==='--help-assets'){const manifest=fs.readFileSync(path.join(root,'src/help-images.js'),'utf8');process.stdout.write(JSON.stringify([...manifest.matchAll(/assets\/help\/[a-z]+-[a-f0-9]{12}\.jpg/g)].map(([file])=>({paths:['channel-library/'+file,'channels/'+file],encoding:'base64',content:fs.readFileSync(path.join(root,file)).toString('base64')}))));return;}
if(process.argv[2]==='--cache-batch'){const manifest=JSON.parse(fs.readFileSync(path.join(root,'dist/catalog-cache.json'),'utf8'));const file=manifest.video_files[Number(process.argv[3])];if(!file)throw new Error('Invalid batch');process.stdout.write(JSON.stringify([{path:'channels/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,'dist',file),'utf8')}]));return;}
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
sources.push('scripts/cache-files.mjs','scripts/channel-page.mjs','scripts/rss-parser.mjs','scripts/daily-collector.mjs','scripts/daily-sync.mjs','scripts/export-public-cache.mjs','tests/daily.test.cjs','supabase/migrations/20261212063600_daily_sync_and_catalog_cache.sql','supabase/migrations/20261212065739_preserve_daily_video_descriptions.sql','supabase/functions/library-daily-sync/index.ts','supabase/functions/library-daily-sync/oidc.js');
sources.push('scripts/title-translator.mjs','scripts/translate-existing.mjs','tests/bilingual-browser.cjs','supabase/migrations/20261212070556_bilingual_video_titles.sql');
sources.push('supabase/migrations/20261212072831_inline_catalog_moderation.sql','tests/inline-admin-browser.cjs');
sources.push('supabase/migrations/20261212075456_optimize_catalog_clock_batches.sql');
sources.push('supabase/migrations/20261212083344_safe_catalog_clock_update.sql');
sources.push('scripts/video-metadata.mjs','scripts/sync-video-metadata.mjs','scripts/sync-client.mjs','tests/metadata.test.cjs','tests/hashtags-browser.cjs','supabase/migrations/20261212091651_video_description_hashtags.sql','supabase/migrations/20261212092304_full_video_description_detail.sql');
sources.push('scripts/sync-http.mjs','supabase/migrations/20261212090713_preserve_korean_source_titles.sql');
sources.push('src/languages.js','scripts/detect-language.mjs','tests/languages.test.cjs','tests/languages-browser.cjs','supabase/migrations/20261212132727_multilingual_catalog_filters.sql');
sources.push('src/auth.js','tests/favorites.test.cjs','tests/favorites-browser.cjs','supabase/migrations/20261213072850_verified_email_favorites.sql');
sources.push('tests/fast-start.test.cjs','tests/fast-start-browser.cjs','supabase/migrations/20261213075414_fast_catalog_bootstrap.sql');
sources.push('src/recommendations.js','scripts/video-statistics.mjs','tests/recommendations.test.cjs','tests/recommendations-browser.cjs','supabase/migrations/20261213081659_personalized_video_recommendations.sql');
sources.push('AGENTS.md','src/help.js','src/help-images.js','src/help.css','scripts/capture-help-screens.cjs','tests/help.test.cjs','tests/help-browser.cjs');
sources.push('pages/copilot-channel-library.yml','pages/legacy-index.html');
const deployed=['index.html','favicon.svg','src/app.js','src/admin.js','src/admin.css','src/requests.js','src/requests.css','src/live-catalog.js','src/catalog.js','src/styles.css','config.json','catalog-meta.json','.nojekyll'];
const entries=[{path:'.github/workflows/channel-library-daily.yml',mode:'100644',type:'blob',content:fs.readFileSync(path.resolve(root,'../.github/workflows/channel-library-daily.yml'),'utf8')}];
deployed.push('src/languages.js','src/auth.js','src/recommendations.js');
deployed.push('src/help.js','src/help-images.js','src/help.css');
deployed.push('catalog-cache.json','catalog.json','shorts-collection-report.json');
for(const file of sources)entries.push({path:'channel-library/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,file),'utf8')});
for(const file of deployed){
 const source=file==='index.html'?'pages/legacy-index.html':path.join('dist',file);
 entries.push({path:'channels/'+file,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,source),'utf8')});
}
process.stdout.write(JSON.stringify(process.argv[2]==='--code-batch'?entries.slice(Number(process.argv[3])*8,(Number(process.argv[3])+1)*8):entries));
