const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');const published=path.resolve(root,'../channels');
const catalog=JSON.parse(fs.readFileSync(path.join(published,'catalog.json'),'utf8'));
const videos=catalog.video_files.flatMap(file=>JSON.parse(fs.readFileSync(path.join(published,file),'utf8')));
fs.mkdirSync(path.join(root,'data'),{recursive:true});
for(const [file,data] of Object.entries({'channels.json':catalog.channels,'videos.json':videos,'meta.json':catalog.meta,'collection-report.json':{collected_at:catalog.meta.collected_at,channels:[]}}))fs.writeFileSync(path.join(root,'data',file),JSON.stringify(data,null,2));
console.log(`Restored ${catalog.channels.length} channels and ${videos.length} videos from the public snapshot`);
