export async function translateTitles(items,{fetchImpl=fetch,pause=()=>new Promise(r=>setTimeout(r,350)),save=async()=>{},progress=()=>{},maxRequests=1500,concurrency=3,maxDurationMs=900000}={}){
 const result={translated:0,failed:0,requests:0,characters:0};let index=0,stopped=false,startQueue=Promise.resolve(),saveQueue=Promise.resolve();const started=Date.now();
 const throttle=()=>{const next=startQueue.then(()=>pause());startQueue=next.catch(()=>{});return next;};
 async function run(){while(!stopped&&index<items.length&&result.requests<maxRequests&&Date.now()-started<maxDurationMs){
  const group=[],params=new URLSearchParams({client:'gtx',sl:'en',tl:'ko'});
  while(index<items.length&&group.length<20){const next=items[index],candidate=new URLSearchParams(params);candidate.append('q',next.title);if(candidate.toString().length>6500&&group.length)break;params.append('q',next.title);group.push(next);index++;}
  let translations=null;
  for(let attempt=0;attempt<3;attempt++){
   try{await throttle();if(result.requests>=maxRequests)throw new Error('Translation request budget');result.requests++;const response=await fetchImpl('https://translate.googleapis.com/translate_a/t?'+params,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw new Error('Translation HTTP '+response.status);const values=await response.json();if(!Array.isArray(values)||values.length!==group.length||values.some(x=>typeof x!=='string'||!x.trim()||x.length>1500))throw new Error('Invalid translation batch');translations=values;break;}
   catch{if(attempt<2)await throttle();}
  }
  if(!translations){result.failed+=group.length;stopped=true;break;}
  const rows=group.map((v,i)=>({id:v.id,title_original:v.title,title_ko:translations[i].trim()}));saveQueue=saveQueue.then(()=>save(rows));await saveQueue;result.translated+=rows.length;result.characters+=group.reduce((n,x)=>n+x.title.length,0);progress(result);
 }}
 await Promise.all(Array.from({length:Math.min(Math.max(concurrency,1),3)},()=>run()));await saveQueue;return result;
}
