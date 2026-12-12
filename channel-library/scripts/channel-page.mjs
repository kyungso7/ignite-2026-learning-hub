import {classify} from '../src/catalog.js';
const text=x=>x?.simpleText||x?.runs?.map(r=>r.text).join('')||'';
function walk(x,fn){if(!x||typeof x!=='object')return;fn(x);for(const v of Object.values(x))if(typeof v==='object')walk(v,fn);}
export function parseChannelPage(html,c){
 const match=html.match(/(?:var ytInitialData = |window\["ytInitialData"\] = |ytInitialData\s*=\s*)(\{.*?\});<\/script>/s);if(!match)throw new Error('Public channel data unavailable');
 const data=JSON.parse(match[1]),metadata=data.metadata?.channelMetadataRenderer;
 const youtube_id=metadata?.externalId||html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
 let avatar=metadata?.avatar?.thumbnails?.at(-1)?.url||html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/)?.[1];
 if(avatar)avatar=avatar.replace(/&amp;/g,'&');
 if(!/^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\//.test(avatar||''))avatar=null;
 let banner=null;walk(data.header,x=>{const sources=x.imageBannerViewModel?.image?.sources||x.banner?.thumbnails;if(sources?.length){const candidate=sources.at(-1)?.url;if(/^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\//.test(candidate||''))banner=candidate;}});
 const tabs=data.contents?.twoColumnBrowseResultsRenderer?.tabs?.map(x=>x.tabRenderer).filter(Boolean)||[],selected=tabs.find(t=>t.selected),videoTab=tabs.find(t=>/\/videos(?:\?|$)/.test(t.endpoint?.commandMetadata?.webCommandMetadata?.url||''));
 if(videoTab&&selected!==videoTab)throw new Error('Videos tab did not load');
 const videos=new Map();
 if(videoTab)walk(selected.content,x=>{
  let v=x.videoRenderer;const l=x.lockupViewModel;
  if(l?.contentType==='LOCKUP_CONTENT_TYPE_VIDEO'){
   const m=l.metadata?.lockupMetadataViewModel,parts=m?.metadata?.contentMetadataViewModel?.metadataRows?.flatMap(r=>r.metadataParts||[])||[];let duration='';walk(l.contentImage?.thumbnailViewModel?.overlays,y=>{if(y.thumbnailBadgeViewModel?.text)duration=y.thumbnailBadgeViewModel.text;});
   v={videoId:l.contentId,title:{simpleText:m?.title?.content||''},lengthText:{simpleText:duration},viewCountText:{simpleText:parts[0]?.text?.content||''},publishedTimeText:{simpleText:parts.find(p=>/ago|streamed|premiered/i.test(p.text?.content||''))?.text?.content||''}};
  }
  if(!/^[\w-]{11}$/.test(v?.videoId||'')||videos.has(v.videoId)||videos.size>=30)return;const title=text(v.title);if(!title)return;const topics=classify(title);
  videos.set(v.videoId,{id:v.videoId,title,channel_id:c.id,format:'video',topics:topics.length?topics:c.topics,language:/[가-힣]/.test(title)?'ko':c.language,description:text(v.descriptionSnippet).slice(0,2000),duration:text(v.lengthText),published_label:text(v.publishedTimeText),views_label:text(v.viewCountText),thumbnail:`https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`});
 });
 return {youtube_id,avatar_url:avatar,banner_url:banner,videos:[...videos.values()]};
}
