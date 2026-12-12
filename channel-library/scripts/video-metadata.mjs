export function extractHashtags(description=''){
 const seen=new Set(),tags=[];
 const text=description.normalize('NFKC').replace(/https?:\/\/\S+/gi,' ');
 for(const m of text.matchAll(/(?:^|[\s,.;:!?()[\]{}「」『』])#([\p{L}\p{M}\p{N}_]+)/gu)){
  const tag=m[1],key=tag.toLocaleLowerCase();if(!seen.has(key)){seen.add(key);tags.push(tag);}
 }
 return tags;
}

// Read only public player JSON. No video, audio, thumbnails or cookies are downloaded.
export async function fetchVideoMetadata(item,{fetchImpl=fetch}={}){
 const locale=item.language==='ko'?'ko':'en';
 const response=await fetchImpl('https://www.youtube.com/watch?v='+encodeURIComponent(item.id)+'&hl='+locale,{headers:{'Accept-Language':locale==='ko'?'ko-KR,ko;q=0.9':'en-US,en;q=0.9'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('YouTube metadata HTTP '+response.status);
 let html='',start=-1,scan=0,searchFrom=0,depth=0,inString=false,escaped=false;
 const parse=chunk=>{
  html+=chunk;if(html.length>4000000)throw Error('Video metadata page too large');
  if(start<0){const marker=/\bytInitialPlayerResponse\s*=\s*/g;marker.lastIndex=searchFrom;const m=marker.exec(html);if(!m){searchFrom=Math.max(0,html.length-100);return null;}start=m.index+m[0].length;scan=start;}
  for(;scan<html.length;scan++){
   const ch=html[scan];if(inString){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')inString=false;continue;}
   if(ch==='"')inString=true;else if(ch==='{'||ch==='[')depth++;else if(ch==='}'||ch===']'){depth--;if(depth===0)return JSON.parse(html.slice(start,scan+1));}
  }
  return null;
 };
 let player=null;
 if(response.body?.getReader){const reader=response.body.getReader(),decoder=new TextDecoder();try{while(!player){const chunk=await reader.read();if(chunk.done){player=parse(decoder.decode());break;}player=parse(decoder.decode(chunk.value,{stream:true}));}}finally{await reader.cancel().catch(()=>{});}}
 else player=parse(await response.text());
 const details=player?.videoDetails;
 if(details?.videoId!==item.id||typeof details.shortDescription!=='string')throw Error('Full public description unavailable');
 if(details.shortDescription.length>10000)throw Error('Description too large');
 return {id:item.id,title_original:item.title,description:details.shortDescription,hashtags:extractHashtags(details.shortDescription)};
}
