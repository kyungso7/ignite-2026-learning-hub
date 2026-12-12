import fs from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {classify,formatDuration,parseDuration} from '../src/catalog.js';
const base=new URL('../',import.meta.url);
const key=process.env.YOUTUBE_API_KEY;
if(!key)throw new Error('Set YOUTUBE_API_KEY for official YouTube Data API synchronization. Public snapshot collection: node scripts/collect-public-videos.mjs');
let channels=JSON.parse(fs.readFileSync(new URL('data/channels.json',base),'utf8'));
let db;
if(process.env.SUPABASE_SERVICE_ROLE_KEY){const config=JSON.parse(fs.readFileSync(new URL('config.public.json',base),'utf8'));db=createClient(process.env.LIBRARY_SUPABASE_URL||config.url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});const active=[];for(let offset=0;;offset+=1000){const {data,error}=await db.from('ms_library_channels').select('data').is('deleted_at',null).order('id').range(offset,offset+999);if(error)throw error;active.push(...data.map(r=>r.data));if(data.length<1000)break;}channels=active;}
const videos=new Map(JSON.parse(fs.readFileSync(new URL('data/videos.json',base),'utf8')).map(v=>[v.id,v]));
if(fs.existsSync(new URL('data/shorts.json',base)))for(const v of JSON.parse(fs.readFileSync(new URL('data/shorts.json',base),'utf8')))videos.set(v.id,v);
async function api(resource,params){const u=new URL('https://www.googleapis.com/youtube/v3/'+resource);u.search=new URLSearchParams({...params,key});const r=await fetch(u,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error(`YouTube ${resource}: HTTP ${r.status}`);return r.json();}
for(const c of channels){
 const info=await api('channels',{part:'snippet,contentDetails',...(c.youtube_id?{id:c.youtube_id}:{forHandle:c.handle})});const item=info.items?.[0];if(!item){console.log(`${c.handle}: unavailable`);continue;}c.youtube_id=item.id;
 let token='';let seen=0;
 do{const batch=await api('playlistItems',{part:'snippet,contentDetails',playlistId:item.contentDetails.relatedPlaylists.uploads,maxResults:'50',...(token?{pageToken:token}:{})});const ids=batch.items.map(v=>v.contentDetails.videoId);if(!ids.length)break;const details=await api('videos',{part:'snippet,contentDetails,statistics',id:ids.join(',')});
 for(const v of details.items||[]){const topics=classify(v.snippet.title);videos.set(v.id,{...videos.get(v.id),id:v.id,key:'video:'+v.id,title:v.snippet.title,channel_handle:c.handle,channel_name:c.name,channel_id:c.id,description:v.snippet.description.slice(0,1000),topics:topics.length?topics:c.topics,language:v.snippet.defaultAudioLanguage?.startsWith('ko')||/[가-힣]/.test(v.snippet.title)?'ko':'en',kind:c.kind,duration:formatDuration(parseDuration(v.contentDetails.duration)),published_label:new Date(v.snippet.publishedAt).toISOString().slice(0,10),published_at:v.snippet.publishedAt,published_at_estimated:false,views:Number(v.statistics.viewCount||0),views_label:Number(v.statistics.viewCount||0).toLocaleString()+' views',thumbnail:v.snippet.thumbnails.high?.url||v.snippet.thumbnails.default.url,url:`https://www.youtube.com/watch?v=${v.id}`,captured_at:new Date().toISOString(),source:'youtube-data-api',rank:c.rank-seen++});}
 token=process.env.FULL_SYNC==='1'?batch.nextPageToken:'';
 }while(token);
 console.log(`${c.handle}: ${seen}`);
}
fs.writeFileSync(new URL('data/channels.json',base),JSON.stringify(channels,null,2));fs.writeFileSync(new URL('data/videos.json',base),JSON.stringify([...videos.values()],null,2));
const meta=JSON.parse(fs.readFileSync(new URL('data/meta.json',base),'utf8'));meta.captured_at=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());fs.writeFileSync(new URL('data/meta.json',base),JSON.stringify(meta,null,2));
if(db){for(const [table,items]of [['ms_library_channels',channels],['ms_library_videos',[...videos.values()]]])for(let i=0;i<items.length;i+=250){const rows=items.slice(i,i+250).map(data=>({id:data.id,...(table.endsWith('videos')?{channel_id:data.channel_id}:{}),data,updated_at:new Date().toISOString()}));const {error}=await db.from(table).upsert(rows);if(error)throw error;}}
console.log(`Updated ${videos.size} videos. Run npm run build to refresh the public site.`);
