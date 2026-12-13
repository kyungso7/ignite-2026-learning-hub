import {worker} from './sync-client.mjs';
import {fetchVideoMetadata,fetchMetadataBatch} from './video-metadata.mjs';
import {syncStatistics} from './video-statistics.mjs';
const shard=Number(process.argv.find(a=>a.startsWith('--shard='))?.split('=')[1]||0);
if(!Number.isInteger(shard)||shard<0||shard>3)throw Error('Invalid metadata shard');
const items=await worker('metadata_candidates',{shard}),started=Date.now();
const apiKey=process.env.YOUTUBE_API_KEY||'';let apiRequests=0,reason='';
let cursor=0,success=0,failed=0,consecutiveFailures=0,stopped=false,saveQueue=Promise.resolve(),buffer=[],errors=[];
const flush=async()=>{while(buffer.length)success+=await worker('metadata_save',{items:buffer.splice(0,25)});while(errors.length)await worker('metadata_errors',{ids:errors.splice(0,50)});};
async function run(){while(!stopped&&cursor<Math.min(items.length,100)&&Date.now()-started<1200000){
 const item=items[cursor++];await new Promise(r=>setTimeout(r,1000));
 try{const row=await fetchVideoMetadata(item);buffer.push(row);consecutiveFailures=0;}
 catch(e){if(/HTTP 429/.test(e.message)){stopped=true;reason='YouTube page rate limit; set YOUTUBE_API_KEY for quota-cheap official batches';}else errors.push(item.id);failed++;consecutiveFailures++;if(failed<=5)console.warn(item.id+': '+e.message);if(consecutiveFailures>=20)stopped=true;}
 if(buffer.length+errors.length>=50){saveQueue=saveQueue.then(()=>flush());await saveQueue;if((success+failed)%500===0)console.log('Descriptions '+(success+failed)+'/'+items.length);}
}}
if(apiKey){
 while(cursor<items.length&&apiRequests<200&&Date.now()-started<1200000){
  const group=items.slice(cursor,cursor+50);apiRequests++;
  try{const result=await fetchMetadataBatch(group,{apiKey});buffer.push(...result.rows);errors.push(...result.missing);failed+=result.missing.length;cursor+=group.length;await flush();}
  catch(e){stopped=true;reason=e.message;console.error(reason);break;}
 }
}else await run();
await saveQueue;await flush();
const statistics=stopped?{stopped:true,reason:'Metadata collection stopped'}:await syncStatistics({apiKey,shard,budget:200-apiRequests,worker,started});
apiRequests+=statistics.api_requests||0;if(statistics.stopped&&!stopped){stopped=true;reason=statistics.reason;}
const report={mode:apiKey?'youtube-data-api':'public-page-limited',api_requests:apiRequests,statistics,reason,shard,candidates:items.length,processed:cursor,saved:success,failed,remaining:items.length-cursor,stopped,duration_seconds:Math.round((Date.now()-started)/1000)};
await worker('metadata_report',{shard,report});console.log(JSON.stringify(report));
if(process.env.GITHUB_STEP_SUMMARY){const fs=await import('node:fs');fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Description hashtags: '+JSON.stringify(report)+'\n');}
if(stopped)throw Error(reason||'Description collection stopped; previous tags were preserved');
