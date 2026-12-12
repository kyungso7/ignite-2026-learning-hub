import fs from 'node:fs';
import {classify} from '../src/catalog.js';
const root=new URL('../',import.meta.url);
const channels=JSON.parse(fs.readFileSync(new URL('data/channels.json',root),'utf8'));
const out=new URL('data/videos.json',root);
const videos=new Map(fs.existsSync(out)?JSON.parse(fs.readFileSync(out,'utf8')).map(v=>[v.id,v]):[]);
const report=[];
const limit=Number(process.env.CHANNEL_LIMIT||channels.length);
const selected=[...channels].sort((a,b)=>b.rank-a.rank).slice(0,limit);
function text(x){return x?.simpleText||x?.runs?.map(r=>r.text).join('')||'';}
function walk(x,fn){if(!x||typeof x!=='object')return;fn(x);for(const v of Object.values(x))if(typeof v==='object')walk(v,fn);}
async function collect(c){
 try{
  const res=await fetch(c.url+'/videos?hl=en',{signal:AbortSignal.timeout(30000),headers:{'Accept-Language':'en-US,en;q=0.8'}});
  if(!res.ok)throw new Error(`HTTP ${res.status}`);
  const html=await res.text();
  const m=html.match(/(?:var ytInitialData = |window\["ytInitialData"\] = |ytInitialData\s*=\s*)(\{.*?\});<\/script>/s);
  if(!m)throw new Error('Public video data unavailable');
  const data=JSON.parse(m[1]);
  const external=html.match(/"externalId":"(UC[\w-]{22})"/)?.[1]||html.match(/"channelId":"(UC[\w-]{22})"/)?.[1];
  if(external)c.youtube_id=external;
  let found=0;
  walk(data,x=>{
   let v=x.videoRenderer;
   const l=x.lockupViewModel;
   if(l && l.contentType==='LOCKUP_CONTENT_TYPE_VIDEO'){
    let videoId=l.contentId;
    if(!videoId)walk(l,y=>{if(!videoId&&y.watchEndpoint?.videoId)videoId=y.watchEndpoint.videoId;});
    const meta=l.metadata?.lockupMetadataViewModel;
    const parts=meta?.metadata?.contentMetadataViewModel?.metadataRows?.flatMap(r=>r.metadataParts||[])||[];
    const overlays=l.contentImage?.thumbnailViewModel?.overlays||[];
    let duration='';walk(overlays,y=>{if(y.thumbnailBadgeViewModel?.text)duration=y.thumbnailBadgeViewModel.text;});
    v={videoId,title:{simpleText:meta?.title?.content||''},lengthText:{simpleText:duration},publishedTimeText:{simpleText:parts.find(p=>/ago|streamed|premiered/i.test(p.text?.content||''))?.text?.content||''},viewCountText:{simpleText:parts[0]?.text?.content||''}};
   }
   if(!v||!v.videoId||found>=30)return;
   const title=text(v.title);if(!title)return;
   const duration=text(v.lengthText);
   const topics=classify(title);if(!topics.length)topics.push(...c.topics);
   const old=videos.get(v.videoId);
   videos.set(v.videoId,{...old,id:v.videoId,key:'video:'+v.videoId,title,channel_handle:c.handle,channel_name:c.name,channel_id:c.id,description:text(v.descriptionSnippet),topics,language:/[가-힣]/.test(title)?'ko':c.language,kind:c.kind,duration,
    published_label:text(v.publishedTimeText),published_at:old?.published_at||null,views_label:text(v.viewCountText),thumbnail:`https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,url:`https://www.youtube.com/watch?v=${v.videoId}`,captured_at:new Date().toISOString(),source:'youtube-public-channel',rank:c.rank-found});
   found++;
  });
  report.push({handle:c.handle,status:'ok',videos:found});
  console.log(`${c.handle}: ${found}`);
 }catch(e){report.push({handle:c.handle,status:'error',message:e.message});console.log(`${c.handle}: ${e.message}`);}
 fs.writeFileSync(out,JSON.stringify([...videos.values()],null,2));
}
let cursor=0;
await Promise.all(Array.from({length:4},async()=>{while(cursor<selected.length)await collect(selected[cursor++]);}));
fs.writeFileSync(new URL('data/channels.json',root),JSON.stringify(channels,null,2));
fs.writeFileSync(new URL('data/collection-report.json',root),JSON.stringify({collected_at:new Date().toISOString(),channels:report,total_videos:videos.size},null,2));
console.log(`Saved ${videos.size} videos`);
