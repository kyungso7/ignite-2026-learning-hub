const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');const out=path.join(root,'dist');
fs.mkdirSync(out,{recursive:true});
for(const file of ['index.html','favicon.svg','src/app.js','src/admin.js','src/admin.css','src/requests.js','src/requests.css','src/live-catalog.js','src/catalog.js','src/languages.js','src/auth.js','src/recommendations.js','src/help.js','src/help-images.js','src/help.css','src/styles.css']){const dest=path.join(out,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,file),dest);}
fs.mkdirSync(path.join(out,'vendor'),{recursive:true});fs.copyFileSync(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),path.join(out,'vendor/supabase.js'));
const channels=JSON.parse(fs.readFileSync(path.join(root,'data/channels.json'),'utf8'));
const sourceVideos=JSON.parse(fs.readFileSync(path.join(root,'data/videos.json'),'utf8'));
const shorts=[...new Map([...sourceVideos.filter(v=>v.format==='short'),...(fs.existsSync(path.join(root,'data/shorts.json'))?JSON.parse(fs.readFileSync(path.join(root,'data/shorts.json'),'utf8')):[])].map(v=>[v.id,v])).values()];
const videos=sourceVideos.filter(v=>v.format!=='short');
const meta=JSON.parse(fs.readFileSync(path.join(root,'data/meta.json'),'utf8'));
const report=JSON.parse(fs.readFileSync(path.join(root,'data/collection-report.json'),'utf8'));
fs.writeFileSync(path.join(out,'catalog-meta.json'),JSON.stringify(meta));
const files=[];fs.mkdirSync(path.join(out,'data'),{recursive:true});
for(let start=0;start<videos.length;start+=500){const file=`data/videos-${String(start/500).padStart(3,'0')}.json`;fs.writeFileSync(path.join(out,file),JSON.stringify(videos.slice(start,start+500)));files.push(file);}
for(let start=0;start<shorts.length;start+=500){const file=`data/shorts-${String(start/500).padStart(3,'0')}.json`;fs.writeFileSync(path.join(out,file),JSON.stringify(shorts.slice(start,start+500)));files.push(file);}
fs.writeFileSync(path.join(out,'catalog.json'),JSON.stringify({channels,videos:[],video_files:files,meta:{...meta,video_count:videos.length,shorts_count:shorts.length,collected_at:report.collected_at,collection_errors:report.channels.filter(x=>x.status==='error').length}}));
if(fs.existsSync(path.join(root,'data/shorts-collection-report.json')))fs.copyFileSync(path.join(root,'data/shorts-collection-report.json'),path.join(out,'shorts-collection-report.json'));
let config={url:process.env.LIBRARY_SUPABASE_URL||'',key:process.env.LIBRARY_SUPABASE_PUBLISHABLE_KEY||''};
if(!config.url && fs.existsSync(path.join(root,'config.public.json')))config=JSON.parse(fs.readFileSync(path.join(root,'config.public.json'),'utf8'));
if(config.url&&!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url))throw new Error('Invalid public Supabase URL');
if(config.key&&!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(config.key))throw new Error('Only a Supabase publishable key may be embedded');
fs.writeFileSync(path.join(out,'config.json'),JSON.stringify(config));fs.writeFileSync(path.join(out,'.nojekyll'),'');
const cacheSource=fs.existsSync(path.join(root,'data/catalog-cache.json'))?path.join(root,'data'):path.resolve(root,'../channels');
if(fs.existsSync(path.join(cacheSource,'catalog-cache.json'))){const cached=JSON.parse(fs.readFileSync(path.join(cacheSource,'catalog-cache.json'),'utf8'));fs.copyFileSync(path.join(cacheSource,'catalog-cache.json'),path.join(out,'catalog-cache.json'));fs.mkdirSync(path.join(out,'cache'),{recursive:true});for(const file of cached.video_files){if(!/^cache\/cards-[a-f0-9]{12}-\d{3,4}\.json$/.test(file))throw new Error('Invalid cache file');fs.copyFileSync(path.join(cacheSource,file),path.join(out,file));}}
console.log(`Built ${channels.length} channels, ${videos.length} videos and ${shorts.length} Shorts to ${out}`);

const helpSource=fs.readFileSync(path.join(root,'src/help-images.js'),'utf8');for(const image of helpSource.matchAll(/assets\/help\/[a-z]+-[a-f0-9]{12}\.jpg/g)){const dest=path.join(out,image[0]);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,image[0]),dest);}
