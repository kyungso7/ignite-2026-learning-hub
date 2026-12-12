import fs from 'node:fs';
import {parseShortsPage} from './shorts-parser.mjs';
const root=new URL('../',import.meta.url),out=new URL('data/shorts.json',root),reportFile=new URL('data/shorts-collection-report.json',root);
const channels=JSON.parse(fs.readFileSync(new URL('data/channels.json',root),'utf8'));
const videos=new Map(fs.existsSync(out)?JSON.parse(fs.readFileSync(out,'utf8')).map(v=>[v.id,v]):[]),report=[];
const selected=[...channels].sort((a,b)=>b.rank-a.rank).slice(0,Number(process.env.CHANNEL_LIMIT||channels.length));let cursor=0;
async function collect(c){
 let result;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const channelUrl=attempt&&c.youtube_id?'https://www.youtube.com/channel/'+c.youtube_id:c.url;
   const response=await fetch(channelUrl+'/shorts?hl=en',{signal:AbortSignal.timeout(30000),headers:{'Accept-Language':'en-US,en;q=0.8'}});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const items=parseShortsPage(await response.text(),c);for(const item of items)videos.set(item.id,item);
   result={handle:c.handle,status:'ok',shorts:items.length};break;
  }catch(e){result={handle:c.handle,status:'error',message:e.message};if(!attempt)await new Promise(resolve=>setTimeout(resolve,1500));}
 }
 report.push(result);fs.writeFileSync(out,JSON.stringify([...videos.values()],null,2));console.log(`${report.length}/${selected.length} ${c.handle}: ${result.status==='ok'?result.shorts:result.message}`);
}
await Promise.all(Array.from({length:4},async()=>{while(cursor<selected.length)await collect(selected[cursor++]);}));
fs.writeFileSync(reportFile,JSON.stringify({collected_at:new Date().toISOString(),total_shorts:videos.size,channels:report},null,2));
console.log(JSON.stringify({shorts:videos.size,channels_with_shorts:report.filter(x=>x.shorts>0).length,errors:report.filter(x=>x.status==='error').length}));
