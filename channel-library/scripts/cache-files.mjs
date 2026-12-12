import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
export function writeCatalogCache(directory,{channels,videos,snapshot_at,meta={}}){
 const cache=path.resolve(directory,'cache');fs.mkdirSync(cache,{recursive:true});
 const files=[],keep=new Set();
 for(let start=0;start<videos.length;start+=1000){const text=JSON.stringify(videos.slice(start,start+1000)),hash=createHash('sha256').update(text).digest('hex').slice(0,12);const name=`cards-${hash}-${String(start/1000).padStart(3,'0')}.json`;fs.writeFileSync(path.join(cache,name),text);files.push('cache/'+name);keep.add(name);}
 for(const name of fs.readdirSync(cache))if(/^cards-[a-f0-9]{12}-\d{3,4}\.json$/.test(name)&&!keep.has(name))fs.unlinkSync(path.join(cache,name));
 const manifest={schema:1,snapshot_at,channels,video_files:files,meta};fs.writeFileSync(path.join(directory,'catalog-cache.json'),JSON.stringify(manifest));return manifest;
}
