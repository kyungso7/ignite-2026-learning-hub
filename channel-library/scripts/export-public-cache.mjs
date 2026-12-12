import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {writeCatalogCache} from './cache-files.mjs';
const root=new URL('../',import.meta.url),config=JSON.parse(fs.readFileSync(new URL('config.public.json',root)));
const rpc=async(name,args)=>{const r=await fetch(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error(name+' HTTP '+r.status);return r.json();};
for(let attempt=0;attempt<3;attempt++){
 const first=await rpc('ms_library_catalog_manifest',{p_since:'1970-01-01T00:00:00Z'});let channels=[],videos=[];
 for(let offset=0;offset<Math.max(1,Number(first.video_count));offset+=1000){const p=await rpc('ms_library_catalog_delta',{p_since:'1970-01-01T00:00:00Z',p_offset:offset});if(!offset)channels=p.channels;videos.push(...p.videos);}
 const last=await rpc('ms_library_catalog_manifest',{p_since:'1970-01-01T00:00:00Z'});if(last.version!==first.version)continue;if(videos.length!==Number(last.video_count))throw new Error('Incomplete snapshot');
 const manifest=writeCatalogCache(fileURLToPath(new URL('data/',root)),{channels,videos,snapshot_at:first.server_time,meta:{last_synced_at:last.last_synced_at}});
 console.log(JSON.stringify({channels:channels.length,videos:videos.length,cache_files:manifest.video_files.length,channels_with_avatars:channels.filter(c=>c.avatar_url).length,channels_with_banners:channels.filter(c=>c.banner_url).length}));break;
}
