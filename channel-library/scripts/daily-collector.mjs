import {parseFeed} from './rss-parser.mjs';import {parseShortsPage} from './shorts-parser.mjs';import {parseChannelPage} from './channel-page.mjs';
export async function collectDaily({channels,known=new Map(),state={},fetchImpl=fetch,now=new Date(),limit=channels.length}){
 if(channels.length>2000)throw new Error('Channel budget exceeded');const updates=new Map(),profiles=[],results=[],nextState={...state};let cursor=0,requests=0,bytes=0;
 const get=async(url,headers={})=>{if(++requests>6000)throw new Error('Request budget exceeded');const r=await fetchImpl(url,{headers:{...headers},signal:AbortSignal.timeout(18000)});if(r.status===304)return {status:304,headers:r.headers,text:''};if(!r.ok)throw new Error('YouTube HTTP '+r.status);const body=await r.text();bytes+=body.length;if(body.length>8000000)throw new Error('Page too large');return {status:r.status,headers:r.headers,text:body};};
 async function channel(c){
  const previous=state[c.id]||{},locale=c.language==='ko'?'ko':'en',localeVersion='source-title-v2:'+locale,headers={'Accept-Language':locale==='ko'?'ko-KR,ko;q=0.9':'en-US,en;q=0.8'};let youtube_id=c.youtube_id||previous.youtube_id,parsedPage=null,feedResult=null,feed=[];
  const put=v=>{const old=known.get(v.id),title=/[가-힣]/.test(old?.title||'')&&!/[가-힣]/.test(v.title)?old.title:v.title;updates.set(v.id,{...v,title,...(/[가-힣]/.test(title)?{language:'ko'}:{}),...(old?.published_at?{published_at:old.published_at,published_label:old.published_label}:{}),...(old?.duration&&!v.duration?{duration:old.duration}:{})});};
  const base=youtube_id?'https://www.youtube.com/channel/'+youtube_id:c.url;
  const longPage=async()=>{try{return parseChannelPage((await get(base+'/videos?hl='+locale,headers)).text,c);}catch{return parseChannelPage((await get(c.url+'/videos?hl='+locale,headers)).text,c);}};
  const shortsPage=async()=>{try{return parseShortsPage((await get('https://www.youtube.com/channel/'+youtube_id+'/shorts?hl='+locale,headers)).text,c);}catch{return parseShortsPage((await get(c.url+'/shorts?hl='+locale,headers)).text,c);}};
  try{
   // First run also resolves avatar URLs. Only URLs are saved; image bytes stay on YouTube.
   if(!youtube_id||!c.avatar_url){parsedPage=await longPage();youtube_id=parsedPage.youtube_id||youtube_id;}
   if(!/^UC[\w-]{22}$/.test(youtube_id||''))throw new Error('Channel ID unavailable');
   let rssFallback=false;
   for(let attempt=0;attempt<2;attempt++){try{feedResult=await get('https://www.youtube.com/feeds/videos.xml?channel_id='+youtube_id,{...headers,...(previous.etag?{'If-None-Match':previous.etag}:{})});if(feedResult.status!==304)feed=parseFeed(feedResult.text,{...c,youtube_id});rssFallback=false;break;}catch{rssFallback=true;}}
   const previousIds=new Set(previous.ids||[]),hasNew=feed.some(v=>!previousIds.has(v.id)&&!known.has(v.id));
   const refresh=rssFallback||!previous.last_success_at||hasNew||!c.avatar_url||previous.title_locale!==localeVersion;
   let shortItems=[];
   if(refresh){
    if(!parsedPage)parsedPage=await longPage();
    // A changed channel refreshes BOTH the long-form and Shorts tabs.
    shortItems=await shortsPage();
   }
   const formats=new Map(Object.entries(previous.formats||{}));for(const v of parsedPage?.videos||[])formats.set(v.id,'video');for(const v of shortItems)formats.set(v.id,'short');
   for(const v of parsedPage?.videos||[])put(v);
   for(const v of shortItems)put(v);
   for(const v of feed){const current=updates.get(v.id),old=current||known.get(v.id);put({...old,...v,title:current?.title||v.title,format:formats.get(v.id)||old?.format||'video',...(old?.format==='short'?{thumbnail:old.thumbnail}:{})});}
   // Repair older Korean videos that were previously captured with hl=en. oEmbed returns
   // the creator's Korean title; never back-translate it and call that the original.
   let repaired=0,repairFailed=0;
   if(locale==='ko'){
    const targets=new Map([...updates.values()].filter(v=>v.channel_id===c.id&&!/[가-힣]/.test(v.title)).map(v=>[v.id,v]));
    if(previous.title_locale!==localeVersion)for(const v of known.values())if(v.channel_id===c.id&&!updates.has(v.id)&&!/[가-힣]/.test(v.title))targets.set(v.id,v);
    for(const v of targets.values())try{
     const url=new URL('https://www.youtube.com/oembed');url.search=new URLSearchParams({url:'https://www.youtube.com/watch?v='+v.id,format:'json',hl:'ko'});
     const metadata=JSON.parse((await get(url.href,headers)).text);
     if(typeof metadata.title==='string'&&metadata.title.length<=500&&/[가-힣]/.test(metadata.title)){put({...v,title:metadata.title,language:'ko'});repaired++;}
    }catch{repairFailed++;}
   }
   if(parsedPage||youtube_id!==c.youtube_id)profiles.push({handle:c.id,youtube_id,avatar_url:parsedPage?.avatar_url||c.avatar_url||null,banner_url:parsedPage?parsedPage.banner_url:c.banner_url||null});
   nextState[c.id]={youtube_id,etag:!rssFallback?feedResult.headers.get('etag')||previous.etag||null:previous.etag||null,ids:feed.length?feed.map(v=>v.id):previous.ids||[],formats:Object.fromEntries([...formats].slice(-60)),last_success_at:now.toISOString(),title_locale:repairFailed?previous.title_locale:localeVersion};
   results.push({handle:c.handle,status:'ok',rss:feed.length,longform:parsedPage?.videos.length||0,shorts:shortItems.length,unchanged:!refresh,rss_fallback:rssFallback,repaired_titles:repaired,title_repair_failed:repairFailed,feed_window_full:feed.length>=15&&feed.every(v=>!known.has(v.id))});
  }catch(e){results.push({handle:c.handle,status:'error',message:e.message});}
 }
 const selected=channels.slice(0,limit);await Promise.all(Array.from({length:4},async()=>{while(cursor<selected.length)await channel(selected[cursor++]);}));
 return {items:[...updates.values()],profiles,state:nextState,report:{collected_at:now.toISOString(),channels:results,requests,download_bytes:bytes,total_channels:selected.length,failed_channels:results.filter(x=>x.status==='error').length,upsert_candidates:updates.size}};
}
