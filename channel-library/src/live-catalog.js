export async function loadLiveCatalog(client,meta={}) {
 const fetchPage=async offset=>{const {data,error}=await client.rpc('ms_library_catalog_page',{p_offset:offset,p_limit:1000});if(error)throw error;if(!data||!Array.isArray(data.videos))throw new Error('카탈로그 응답이 올바르지 않습니다.');return data;};
 const first=await fetchPage(0),total=Number(first.total);
 if(!Number.isSafeInteger(total)||total<0||total>1000000||!Array.isArray(first.channels))throw new Error('카탈로그 크기를 확인할 수 없습니다.');
 const pages=[first.videos],offsets=[];for(let offset=1000;offset<total;offset+=1000)offsets.push(offset);
 let index=0;
 await Promise.all(Array.from({length:Math.min(4,offsets.length)},async()=>{while(index<offsets.length){const i=index++;const result=await fetchPage(offsets[i]);if(Number(result.total)!==total)throw new Error('목록이 변경되었습니다. 새로고침해 주세요.');pages[i+1]=result.videos;}}));
 const videos=pages.flat();
 if(videos.length!==total||new Set(videos.map(v=>v.id)).size!==total)throw new Error('카탈로그가 변경되었습니다. 다시 불러와 주세요.');
 return {channels:first.channels,videos,meta:{...meta,channel_count:first.channels.length,video_count:total}};
}
