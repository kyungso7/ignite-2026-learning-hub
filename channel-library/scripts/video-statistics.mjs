const counter=value=>typeof value==='string'&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null;
export async function fetchStatisticsBatch(items,{apiKey,fetchImpl=fetch}={}){
 if(!apiKey||!Array.isArray(items)||items.length<1||items.length>50)throw Error('Invalid statistics batch');
 const url=new URL('https://www.googleapis.com/youtube/v3/videos');url.search=new URLSearchParams({part:'statistics,snippet',id:items.map(v=>v.id).join(','),fields:'items(id,statistics(viewCount,likeCount),snippet(publishedAt))',key:apiKey});
 let response;try{response=await fetchImpl(url.href,{signal:AbortSignal.timeout(25000)});}catch{throw Error('YouTube statistics network failure');}
 if(!response.ok){const body=await response.json().catch(()=>({})),reason=String(body.error?.errors?.[0]?.reason||'request_failed').replace(/[^A-Za-z0-9_]/g,'').slice(0,80);throw Error('YouTube statistics HTTP '+response.status+' ('+reason+')');}
 const body=await response.json();if(!Array.isArray(body.items))throw Error('Invalid YouTube statistics response');
 const requested=new Set(items.map(v=>v.id)),rows=[];for(const value of body.items){const views=counter(value.statistics?.viewCount);if(!requested.has(value.id)||views===null)continue;rows.push({id:value.id,view_count:views,like_count:counter(value.statistics?.likeCount),...(Number.isFinite(Date.parse(value.snippet?.publishedAt))?{published_at:new Date(value.snippet.publishedAt).toISOString()}:{})});requested.delete(value.id);}
 return {rows,missing:[...requested]};
}
export async function syncStatistics({apiKey,shard,budget=200,worker,fetchImpl=fetch,now=Date.now,started=now()}){
 const report={candidates:0,saved:0,missing:0,api_requests:0,remaining:0,stopped:false};if(!apiKey){report.reason='API key unavailable';return report;}
 const items=await worker('statistics_candidates',{shard});report.candidates=items.length;let cursor=0;
 while(cursor<items.length&&report.api_requests<budget&&now()-started<1200000){
  const batch=items.slice(cursor,cursor+50);report.api_requests++;try{const result=await fetchStatisticsBatch(batch,{apiKey,fetchImpl});report.saved+=await worker('statistics_save',{items:[...result.rows,...result.missing.map(id=>({id,unavailable:true}))]});report.missing+=result.missing.length;cursor+=batch.length;}catch(error){report.stopped=true;report.reason=error.message;break;}
 }
 report.remaining=items.length-cursor;return report;
}
