import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
import {sortItems} from '../src/catalog.js';
export function writeCatalogCache(directory,{channels,videos,snapshot_at,meta={}}){
 const cache=path.resolve(directory,'cache');fs.mkdirSync(cache,{recursive:true});
 const files=[],keep=new Set();
 for(let start=0;start<videos.length;start+=1000){const text=JSON.stringify(videos.slice(start,start+1000)),hash=createHash('sha256').update(text).digest('hex').slice(0,12);const name=`cards-${hash}-${String(start/1000).padStart(3,'0')}.json`;fs.writeFileSync(path.join(cache,name),text);files.push('cache/'+name);keep.add(name);}
 for(const name of fs.readdirSync(cache))if(/^cards-[a-f0-9]{12}-\d{3,4}\.json$/.test(name)&&!keep.has(name))fs.unlinkSync(path.join(cache,name));
 const counts=new Map();for(const v of videos)counts.set(v.channel_id,(counts.get(v.channel_id)||0)+1);
 const longform=videos.filter(v=>v.format!=='short'),shorts=videos.filter(v=>v.format==='short');const languages=items=>Object.fromEntries([...new Set(items.map(v=>v.language).filter(Boolean))].sort().map(code=>[code,items.filter(v=>v.language===code).length]));
 const manifest={schema:2,snapshot_at,channels:channels.map(c=>({...c,video_count:counts.get(c.id)||0})),video_files:files,preview_videos:[...sortItems(longform).slice(0,72),...sortItems(shorts).slice(0,72)],meta:{...meta,channel_count:channels.length,video_count:videos.length,longform_count:longform.length,shorts_count:shorts.length,video_languages:languages(longform),shorts_languages:languages(shorts)}};fs.writeFileSync(path.join(directory,'catalog-cache.json'),JSON.stringify(manifest));return manifest;
}
