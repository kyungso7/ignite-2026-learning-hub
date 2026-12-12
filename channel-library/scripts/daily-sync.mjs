import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {readSyncJson} from './sync-http.mjs';
import {translateTitles} from './title-translator.mjs';
import {collectDaily} from './daily-collector.mjs';import {writeCatalogCache} from './cache-files.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),site=path.resolve(root,'../channels');
const endpoint='https://qghntdtpalrbcvdixcvk.supabase.co/functions/v1/library-daily-sync';
const dry=process.argv.includes('--dry-run'),limit=Number(process.argv.find(x=>x.startsWith('--limit='))?.split('=')[1]||2000);
let token='',tokenUntil=0;
async function identity(){
 if(Date.now()<tokenUntil)return token;
 if(!process.env.ACTIONS_ID_TOKEN_REQUEST_URL||!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw new Error('Run this task from the trusted GitHub Actions workflow');
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);url.searchParams.set('audience',endpoint);
 const r=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('OIDC token request failed');token=(await r.json()).value;tokenUntil=Date.now()+120000;return token;
}
async function worker(op,args={}){
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await identity(),'Content-Type':'application/json'},body:JSON.stringify({op,...args}),signal:AbortSignal.timeout(35000)});
  if(r.ok)return readSyncJson(r);const details=await r.json().catch(()=>({}));if(r.status===403)tokenUntil=0;if(attempt===2)throw new Error('Sync operation '+op+' failed (HTTP '+r.status+'): '+(details.code||'')+' '+(details.message||details.error||''));await new Promise(resolve=>setTimeout(resolve,2000*(attempt+1)));
 }
}
function knownCatalog(){
 const known=new Map(),manifestFile=path.join(site,'catalog-cache.json');
 if(fs.existsSync(manifestFile)){const m=JSON.parse(fs.readFileSync(manifestFile));for(const file of m.video_files){if(!/^cache\/cards-[a-f0-9]{12}-\d{3,4}\.json$/.test(file))throw new Error('Invalid cache path');for(const v of JSON.parse(fs.readFileSync(path.join(site,file))))known.set(v.id,v);}}
 else if(dry)for(const file of ['videos.json','shorts.json'])if(fs.existsSync(path.join(root,'data',file)))for(const v of JSON.parse(fs.readFileSync(path.join(root,'data',file))))known.set(v.id,v);
 return known;
}
async function exportCache(){
 for(let attempt=0;attempt<3;attempt++){
  const first=await worker('manifest'),videos=[];let channels=[];
  for(let offset=0;offset<Math.max(1,Number(first.video_count));offset+=1000){const p=await worker('export',{offset});if(offset===0)channels=p.channels;videos.push(...p.videos);}
  const last=await worker('manifest');if(first.version!==last.version)continue;
  if(videos.length!==Number(last.video_count)||new Set(videos.map(v=>v.id)).size!==videos.length)throw new Error('Incomplete public snapshot');
  return writeCatalogCache(site,{channels,videos,snapshot_at:first.server_time,meta:{last_synced_at:last.last_synced_at}});
 }
 throw new Error('Catalog changed during export');
}
const channels=dry?JSON.parse(fs.readFileSync(path.join(root,'data/channels.json'))):await worker('channels');
const stateFile=path.join(site,'sync-state.json'),state=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile)):{},known=knownCatalog();
const collected=await collectDaily({channels,known,state,limit});
const report=collected.report;
if(!report.total_channels||report.failed_channels===report.total_channels||report.failed_channels>Math.max(2,Math.floor(report.total_channels*.2)))throw new Error('Too many channels failed; keeping the previous published snapshot. '+JSON.stringify(report.channels.filter(c=>c.status==='error').slice(0,10)));
if(dry){fs.mkdirSync(path.join(root,'test-results'),{recursive:true});fs.writeFileSync(path.join(root,'test-results/daily-dry-run.json'),JSON.stringify(collected));console.log(JSON.stringify(report,null,2));}
else{
 let changed=0;for(let i=0;i<collected.items.length;i+=250)changed+=await worker('upsert',{items:collected.items.slice(i,i+250)});
 for(const profile of collected.profiles)await worker('channel_id',profile);
 const candidates=await worker('translation_candidates');let buffered=[];const flush=async()=>{if(buffered.length){await worker('translations',{items:buffered});buffered=[];}};report.translation=await translateTitles(candidates,{save:async rows=>{buffered.push(...rows);if(buffered.length>=200)await flush();},progress:r=>{if(r.translated%1000===0)console.log('Translated titles: '+r.translated+'/'+candidates.length);}});await flush();report.translation.pending=candidates.length-report.translation.translated;
 report.changed_rows=changed;await worker('report',{report});await exportCache();
 const active=new Set(channels.map(c=>c.id));fs.writeFileSync(stateFile,JSON.stringify(Object.fromEntries(Object.entries(collected.state).filter(([id])=>active.has(id)))));
 fs.writeFileSync(path.join(site,'sync-report.json'),JSON.stringify(report));
 const summary=`Daily Channel Library sync\n\n- Collected at: ${report.collected_at}\n- Channels: ${report.total_channels}; failed: ${report.failed_channels}\n- Changed videos: ${changed}\n- YouTube requests: ${report.requests}; YouTube Data API units: 0\n- Thumbnail/avatar files uploaded: 0\n- RSS feed windows full: ${report.channels.filter(c=>c.feed_window_full).length}\n`;
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
 console.log(summary);for(const c of report.channels.filter(c=>c.status==='error'))console.warn(c.handle+': '+c.message);
}

