function hydrate(channels,videos,manifest,meta,partial=false){
 const excludedChannels=new Set(manifest.excluded_channels),excludedVideos=new Set(manifest.excluded_videos);
 const visibleChannels=[...channels.values()].filter(c=>!excludedChannels.has(c.id)).map(c=>({...c,key:'channel:'+c.id,url:'https://www.youtube.com/'+c.handle,topics:c.topics||[]}));
 const parents=new Map(visibleChannels.map(c=>[c.id,c]));
 const visibleVideos=[...videos.values()].filter(v=>parents.has(v.channel_id)&&!excludedVideos.has(v.id)).map(v=>{const c=parents.get(v.channel_id);return {...v,key:'video:'+v.id,channel_name:c.name,channel_handle:c.handle,kind:c.kind,language:v.language||c.language,topics:v.topics||c.topics||[],description:'',url:'https://www.youtube.com/'+(v.format==='short'?'shorts/':'watch?v=')+v.id};});
 if(!partial){const counts=new Map();for(const v of visibleVideos)counts.set(v.channel_id,(counts.get(v.channel_id)||0)+1);for(const c of visibleChannels)c.video_count=counts.get(c.id)||0;}
 if(!partial&&visibleVideos.length!==Number(manifest.video_count))throw new Error('목록이 변경되었습니다. 새로고침해 주세요.');
 if(manifest.channel_count!==undefined&&visibleChannels.length!==Number(manifest.channel_count))throw new Error('채널 목록이 변경되었습니다. 새로고침해 주세요.');
 return {partial,channels:visibleChannels,videos:visibleVideos,meta:{...meta,last_synced_at:manifest.last_synced_at,channel_count:visibleChannels.length,video_count:Number(manifest.video_count)}};
}
export async function loadLiveCatalog(client,meta={},options={}){
 const fetcher=options.fetcher||globalThis.fetch;
 const get=async path=>{const r=await fetcher(options.baseURL?new URL(path,options.baseURL):path,{cache:path.includes('catalog-cache.json')?'no-cache':'force-cache'});if(!r.ok)throw new Error('목록 캐시를 불러오지 못했습니다.');return r.json();};
 const snapshot=options.snapshot||await get('./catalog-cache.json');if(snapshot.bootstrapError)throw snapshot.bootstrapError;
 if(![1,2].includes(snapshot.schema)||!Number.isFinite(Date.parse(snapshot.snapshot_at))||!Array.isArray(snapshot.channels)||!Array.isArray(snapshot.video_files)||snapshot.video_files.length>2000||snapshot.video_files.some(p=>!/^cache\/cards-[a-f0-9]{12}-\d{3,4}\.json$/.test(p)))throw new Error('목록 캐시가 올바르지 않습니다.');
 const rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw error;return data;};
 if(options.initial&&snapshot.schema===2){
  if(!Array.isArray(snapshot.preview_videos)||snapshot.preview_videos.length>256||new Set(snapshot.preview_videos.map(v=>v.id)).size!==snapshot.preview_videos.length)throw new Error('미리보기 목록이 올바르지 않습니다.');
  const state=await rpc('ms_library_channel_state',{p_since:snapshot.snapshot_at}),manifest=state?.manifest;
  if(!manifest||!Array.isArray(manifest.excluded_channels)||!Array.isArray(manifest.excluded_videos)||!Array.isArray(state.channels)||!state.video_counts||!Number.isSafeInteger(Number(state.shorts_count)))throw new Error('공개 상태를 확인하지 못했습니다.');
  const channels=new Map(snapshot.channels.map(c=>[c.id,c]));for(const c of state.channels)channels.set(c.id,{...channels.get(c.id),...c});for(const [id,count]of Object.entries(state.video_counts))if(channels.has(id))channels.set(id,{...channels.get(id),video_count:Number(count)});
  const videos=new Map(snapshot.preview_videos.map(v=>[v.id,v]));return hydrate(channels,videos,manifest,{...meta,...snapshot.meta,shorts_count:Number(state.shorts_count),longform_count:Number(manifest.video_count)-Number(state.shorts_count)},true);
 }
 let initialManifest=rpc('ms_library_catalog_manifest',{p_since:snapshot.snapshot_at}).then(data=>({data}),error=>({error}));
 const pages=[];let index=0;await Promise.all(Array.from({length:Math.min(8,snapshot.video_files.length)},async()=>{while(index<snapshot.video_files.length){const i=index++;const batch=await get('./'+snapshot.video_files[i]);if(!Array.isArray(batch))throw new Error('목록 캐시가 올바르지 않습니다.');pages[i]=batch;}}));
 const baseline=pages.flat();if(new Set(baseline.map(v=>v.id)).size!==baseline.length)throw new Error('목록에 중복 항목이 있습니다.');
 for(let attempt=0;attempt<3;attempt++){
  const channels=new Map(snapshot.channels.map(c=>[c.id,c])),videos=new Map(baseline.map(v=>[v.id,v]));
  const first=initialManifest?await initialManifest:null;initialManifest=null;if(first?.error)throw first.error;let manifest=first?first.data:await rpc('ms_library_catalog_manifest',{p_since:snapshot.snapshot_at});
  if(!manifest||!Array.isArray(manifest.excluded_channels)||!Array.isArray(manifest.excluded_videos)||!Number.isSafeInteger(Number(manifest.changed_count))||Number(manifest.changed_count)<0||Number(manifest.changed_count)>1000000)throw new Error('공개 상태를 확인하지 못했습니다.');
  if(manifest.changed_count||manifest.changed_channels){
   for(let offset=0;offset<Math.max(1,Number(manifest.changed_count));offset+=1000){
    const delta=await rpc('ms_library_catalog_delta',{p_since:snapshot.snapshot_at,p_offset:offset});if(!Array.isArray(delta?.channels)||!Array.isArray(delta?.videos))throw new Error('변경 목록을 확인하지 못했습니다.');
    for(const c of delta.channels)channels.set(c.id,c);for(const v of delta.videos)videos.set(v.id,v);
   }
   const latest=await rpc('ms_library_catalog_manifest',{p_since:snapshot.snapshot_at});
   if(latest.version!==manifest.version){try{return hydrate(channels,videos,latest,{...meta,...snapshot.meta});}catch{continue;}}
   manifest=latest;
  }
  return hydrate(channels,videos,manifest,{...meta,...snapshot.meta});
 }
 throw new Error('목록이 변경 중입니다. 잠시 후 새로고침해 주세요.');
}
