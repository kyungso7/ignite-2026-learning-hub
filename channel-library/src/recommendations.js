const count=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
const clamp=value=>Math.max(0,Math.min(1,value));
const tagKey=value=>String(value).normalize('NFKC').toLowerCase();
export function interestProfile(catalog,personal={}){
 const byKey=new Map([...catalog.channels,...catalog.videos].map(item=>[item.key||(item.title?'video:':'channel:')+item.id,item]));
 const channels=new Map(),topics=new Map(),tags=new Map();let signals=0;
 const add=(map,key,weight)=>{if(key)map.set(key,(map.get(key)||0)+weight);};
 for(const [key,state]of Object.entries(personal)){
  const item=byKey.get(key),weight=(state.saved?4:0)+(item?.title&&state.completed?2:0);if(!item||!weight)continue;signals++;
  add(channels,item.channel_id||item.id,weight);for(const topic of new Set(item.topics||[]))add(topics,topic,weight);for(const tag of new Set((item.hashtags||[]).map(tagKey)))add(tags,tag,weight);
 }
 return {channels,topics,tags,signals,personal};
}
export function publicVideoScore(item,now=Date.now()){
 const views=count(item.view_count??item.views),published=Date.parse(item.published_at),age=Number.isFinite(published)?Math.max(0,(now-published)/86400000):null;
 const reach=clamp(Math.log10(views+1)/7),velocity=age===null?0:clamp(Math.log10(views/Math.max(age,1)+1)/5),freshness=age===null?.05:Math.exp(-age/120);
 const hasLikes=item.like_count!==null&&item.like_count!==undefined&&Number.isSafeInteger(Number(item.like_count))&&Number(item.like_count)>=0;
 const reaction=views?clamp(count(item.like_count)/views/.08)*views/(views+200):0;
 return (.35*reach+.25*velocity+.20*freshness+(hasLikes?.20*reaction:0))/(hasLikes?1:.8);
}
export function recommendedVideos(items,{profile=null,now=Date.now()}={}){
 const topicMax=Math.max(1,...(profile?.topics.values()||[])),tagMax=Math.max(1,...(profile?.tags.values()||[]));
 const scores=new Map(items.map(item=>{
  const base=publicVideoScore(item,now);if(!profile?.signals)return [item,base];
  const channel=clamp((profile.channels.get(item.channel_id)||0)/4),topics=(item.topics||[]).map(t=>(profile.topics.get(t)||0)/topicMax),tags=(item.hashtags||[]).map(t=>(profile.tags.get(tagKey(t))||0)/tagMax);
  const affinity=.55*channel+.35*(topics.length?topics.reduce((n,x)=>n+x,0)/topics.length:0)+.10*(tags.length?Math.max(...tags):0),state=profile.personal[item.key||'video:'+item.id]||{};
  return [item,.55*base+.45*affinity-(state.completed?.18:0)-(state.saved?.04:0)];
 }));
 return [...items].sort((a,b)=>scores.get(b)-scores.get(a)||(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0)||String(a.id).localeCompare(String(b.id),'en'));
}
