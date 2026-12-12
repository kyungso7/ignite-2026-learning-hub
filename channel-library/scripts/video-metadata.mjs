import {detectLanguage} from './detect-language.mjs';
export function extractHashtags(description=''){
 const seen=new Set(),tags=[];
 const text=description.normalize('NFKC').replace(/https?:\/\/\S+/gi,' ');
 for(const m of text.matchAll(/(?:^|[\s,.;:!?()[\]{}「」『』])#([\p{L}\p{M}\p{N}_]+)/gu)){
  const tag=m[1],key=tag.toLocaleLowerCase();if(!seen.has(key)){seen.add(key);tags.push(tag);}
 }
 return tags;
}

// videos.list is 1 quota unit for up to 50 known IDs. No search.list calls.
export async function fetchMetadataBatch(items,{apiKey,fetchImpl=fetch}={}){
 if(!apiKey||items.length<1||items.length>50)throw Error('Invalid YouTube metadata batch');
 const url=new URL('https://www.googleapis.com/youtube/v3/videos');
 url.search=new URLSearchParams({part:'snippet',id:items.map(v=>v.id).join(','),fields:'items(id,snippet(title,description,defaultAudioLanguage,defaultLanguage))',key:apiKey});
 let response;try{response=await fetchImpl(url.href,{signal:AbortSignal.timeout(25000)});}catch{throw Error('YouTube videos.list network failure');}
 if(!response.ok){const body=await response.json().catch(()=>({})),reason=String(body.error?.errors?.[0]?.reason||'request_failed').replace(/[^A-Za-z0-9_]/g,'').slice(0,80);throw Error('YouTube videos.list HTTP '+response.status+' ('+reason+')');}
 const body=await response.json();if(!Array.isArray(body.items))throw Error('Invalid YouTube videos.list response');
 const requested=new Map(items.map(v=>[v.id,v])),rows=[];
 for(const value of body.items){const original=requested.get(value.id);if(!original||typeof value.snippet?.description!=='string')continue;const description=value.snippet.description;if(description.length>10000)throw Error('Description too large');rows.push({id:value.id,title_original:original.title,description,hashtags:extractHashtags(description),...detectLanguage(value.snippet)});requested.delete(value.id);}
 return {rows,missing:[...requested.keys()]};
}

export function descriptionFromWatchData(data,id){
 if(data?.currentVideoEndpoint?.watchEndpoint?.videoId!==id)return undefined;
 const main=data.contents?.twoColumnWatchNextResults?.results?.results?.contents||[];
 for(const row of main){const info=row.videoSecondaryInfoRenderer;if(!info)continue;const text=info.attributedDescription?.content??info.description?.simpleText??info.description?.runs?.map(r=>r.text).join('');if(typeof text==='string')return text;}
 for(const panel of data.engagementPanels||[]){const items=panel.engagementPanelSectionListRenderer?.content?.structuredDescriptionContentRenderer?.items||[];for(const row of items){const text=row.expandableVideoDescriptionBodyRenderer?.attributedDescriptionBodyText?.content;if(typeof text==='string')return text;}}
 return undefined;
}
function embeddedReader(name){
 let value=null,start=-1,scan=0,searchFrom=0,depth=0,inString=false,escaped=false;
 return html=>{
  if(value)return value;
  if(start<0){const marker=new RegExp('\\b'+name+'\\s*=\\s*','g');marker.lastIndex=searchFrom;const m=marker.exec(html);if(!m){searchFrom=Math.max(0,html.length-100);return null;}start=m.index+m[0].length;scan=start;}
  for(;scan<html.length;scan++){const ch=html[scan];if(inString){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')inString=false;continue;}
   if(ch==='"')inString=true;else if(ch==='{'||ch==='[')depth++;else if(ch==='}'||ch===']'){depth--;if(depth===0){value=JSON.parse(html.slice(start,scan+1));return value;}}
  }
  return null;
 };
}
// Read public page JSON only. No media files or cookies are downloaded.
export async function fetchVideoMetadata(item,{fetchImpl=fetch}={}){
 const locale=item.language==='ko'?'ko':'en';
 const response=await fetchImpl('https://www.youtube.com/watch?v='+encodeURIComponent(item.id)+'&hl='+locale,{headers:{'Accept-Language':locale==='ko'?'ko-KR,ko;q=0.9':'en-US,en;q=0.9'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('YouTube metadata HTTP '+response.status);
 let html='',description,player=null,data=null;const readPlayer=embeddedReader('ytInitialPlayerResponse'),readData=embeddedReader('ytInitialData');
 const parse=chunk=>{html+=chunk;if(html.length>8000000)throw Error('Video metadata page too large');player=readPlayer(html);if(player?.videoDetails?.videoId===item.id&&typeof player.videoDetails.shortDescription==='string')description=player.videoDetails.shortDescription;else{data=readData(html);description=descriptionFromWatchData(data,item.id);}};
 if(response.body?.getReader){const reader=response.body.getReader(),decoder=new TextDecoder();try{while(description===undefined&&!(player&&data)){const chunk=await reader.read();if(chunk.done){parse(decoder.decode());break;}parse(decoder.decode(chunk.value,{stream:true}));}}finally{await reader.cancel().catch(()=>{});}}
 else parse(await response.text());
 if(typeof description!=='string')throw Error('Full public description unavailable (player='+String(player?.playabilityStatus?.status||'missing')+', watchData='+!!data+')');
 if(description.length>10000)throw Error('Description too large');
 return {id:item.id,title_original:item.title,description,hashtags:extractHashtags(description),...detectLanguage({title:item.title,description})};
}
