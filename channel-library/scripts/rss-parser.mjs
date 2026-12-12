import {classify} from '../src/catalog.js';
export function decodeXML(s=''){return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,e)=>{const fixed={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};if(fixed[e])return fixed[e];const n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';});}
export function parseFeed(xml,channel){
 if(xml.length>512000||!/<feed\b/.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error('Invalid YouTube feed');
 const channelId=xml.match(/<yt:channelId>([^<]+)<\/yt:channelId>/)?.[1];if(channelId!==channel.youtube_id)throw new Error('Feed channel mismatch');
 const read=(s,name)=>decodeXML(s.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+name+'>'))?.[1]||'').trim();
 const items=[];
 for(const match of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g)){
  const entry=match[1],id=read(entry,'yt:videoId'),title=read(entry,'title').slice(0,500),published=read(entry,'published'),topics=classify(title);
  if(!/^[\w-]{11}$/.test(id)||!title||!Number.isFinite(Date.parse(published)))throw new Error('Invalid feed entry');
  const count=entry.match(/<media:statistics\b[^>]*\bviews="(\d+)"/)?.[1];
  items.push({id,title,channel_id:channel.id,channel_name:channel.name,channel_handle:channel.handle,description:read(entry,'media:description').slice(0,2000),topics:topics.length?topics:channel.topics,language:/[가-힣]/.test(title)?'ko':channel.language,kind:channel.kind,
   published_at:new Date(published).toISOString(),published_label:published.slice(0,10),...(count?{views:Number(count),views_label:Number(count).toLocaleString('en-US')+' views'}:{}),thumbnail:`https://i.ytimg.com/vi/${id}/hqdefault.jpg`,rank:channel.rank,source:'youtube-rss-daily'});
 }
 return items;
}
