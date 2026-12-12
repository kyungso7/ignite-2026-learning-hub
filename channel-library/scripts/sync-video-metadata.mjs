import {worker} from './sync-client.mjs';
import {fetchVideoMetadata} from './video-metadata.mjs';
const shard=Number(process.argv.find(a=>a.startsWith('--shard='))?.split('=')[1]||0);
if(!Number.isInteger(shard)||shard<0||shard>3)throw Error('Invalid metadata shard');
const items=await worker('metadata_candidates',{shard}),started=Date.now();
let cursor=0,success=0,failed=0,consecutiveFailures=0,stopped=false,saveQueue=Promise.resolve(),buffer=[],errors=[];
const flush=async()=>{while(buffer.length)success+=await worker('metadata_save',{items:buffer.splice(0,25)});while(errors.length)await worker('metadata_errors',{ids:errors.splice(0,50)});};
async function run(){while(!stopped&&cursor<items.length&&Date.now()-started<1200000){
 const item=items[cursor++];
 try{const row=await fetchVideoMetadata(item);buffer.push(row);consecutiveFailures=0;}
 catch(e){errors.push(item.id);failed++;consecutiveFailures++;if(failed<=5)console.warn(item.id+': '+e.message);if(consecutiveFailures>=20)stopped=true;}
 if(buffer.length+errors.length>=50){saveQueue=saveQueue.then(()=>flush());await saveQueue;if((success+failed)%500===0)console.log('Descriptions '+(success+failed)+'/'+items.length);}
}}
await Promise.all(Array.from({length:6},()=>run()));await saveQueue;await flush();
const report={shard,candidates:items.length,processed:cursor,saved:success,failed,remaining:items.length-cursor,stopped,duration_seconds:Math.round((Date.now()-started)/1000)};
await worker('metadata_report',{shard,report});console.log(JSON.stringify(report));
if(process.env.GITHUB_STEP_SUMMARY){const fs=await import('node:fs');fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Description hashtags: '+JSON.stringify(report)+'\n');}
if(items.length&&success===0&&failed)throw Error('No public descriptions could be collected; previous tags were preserved');
