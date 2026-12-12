import {classify} from '../src/catalog.js';
const text=x=>x?.simpleText||x?.runs?.map(r=>r.text).join('')||'';
function walk(x,fn){if(!x||typeof x!=='object')return;fn(x);for(const value of Object.values(x))if(typeof value==='object')walk(value,fn);}
export function parseShortsPage(html,channel,limit=30){
 const match=html.match(/(?:var ytInitialData = |window\["ytInitialData"\] = |ytInitialData\s*=\s*)(\{.*?\});<\/script>/s);
 if(!match)throw new Error('Public channel data unavailable');
 const data=JSON.parse(match[1]);
 const tabs=data.contents?.twoColumnBrowseResultsRenderer?.tabs?.map(x=>x.tabRenderer).filter(Boolean);
 if(!tabs)throw new Error('Channel tabs unavailable');
 const selected=tabs.find(x=>x.selected);
 const shortsTab=tabs.find(x=>/\/shorts(?:\?|$)/.test(x.endpoint?.commandMetadata?.webCommandMetadata?.url||''));
 if(!shortsTab)return [];
 if(selected!==shortsTab)throw new Error('Shorts tab did not load');
 const items=new Map();
 walk(selected.content,x=>{
  const modern=x.shortsLockupViewModel,legacy=x.reelItemRenderer;
  if(!modern&&!legacy)return;
  const id=modern?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId||modern?.entityId?.match(/shorts-shelf-item-([\w-]{11})$/)?.[1]||legacy?.videoId;
  const title=modern?.overlayMetadata?.primaryText?.content||text(legacy?.headline);
  if(!/^[\w-]{11}$/.test(id||'')||!title||items.has(id)||items.size>=limit)return;
  const topics=classify(title);
  const images=modern?.thumbnailViewModel?.thumbnailViewModel?.image?.sources||legacy?.thumbnail?.thumbnails||[];
  const thumbnail=images.find(i=>i.height>i.width)?.url||images.at(-1)?.url||`https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  items.set(id,{id,key:'video:'+id,format:'short',title,channel_id:channel.id,channel_handle:channel.handle,channel_name:channel.name,
   topics:topics.length?topics:channel.topics,language:/[가-힣]/.test(title)?'ko':channel.language,kind:channel.kind,
   description:'',duration:'',published_at:null,published_label:'',views_label:modern?.overlayMetadata?.secondRow?.metadataParts?.map(p=>p.text?.content||'').join(' ')||text(legacy?.viewCountText),
   thumbnail,url:`https://www.youtube.com/shorts/${id}`,captured_at:new Date().toISOString(),source:'youtube-public-shorts-tab',rank:channel.rank-items.size});
 });
 if(!items.size&&!JSON.stringify(selected.content).match(/no shorts|no videos|hasn.t uploaded|not uploaded/i)){
  let rawItems=0;walk(selected.content,x=>{if(x.richItemRenderer)rawItems++;});if(rawItems)throw new Error('Unsupported shorts item layout');
 }
 return [...items.values()];
}
