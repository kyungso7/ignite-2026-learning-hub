import {verifyWorkflow} from './oidc.js';
Deno.serve(async(request:Request)=>{
 if(request.method!=='POST')return new Response(null,{status:405});
 try{await verifyWorkflow((request.headers.get('authorization')||'').replace(/^Bearer /,''));}catch{return new Response(null,{status:403});}
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default;
 if(!url||!service)return new Response(null,{status:503});
 try{
  const body=await request.text();if(body.length>750000)return new Response(null,{status:413});const input=JSON.parse(body);
  const operations:Record<string,[string,unknown]>={translation_candidates:['ms_library_translation_candidates',{p_limit:20000}],translations:['ms_library_save_translations',{p_items:input.items}],channels:['ms_library_daily_channels',{}],upsert:['ms_library_daily_upsert',{p_items:input.items}],channel_id:['ms_library_daily_channel_id',{p_handle:input.handle,p_youtube_id:input.youtube_id,p_avatar_url:input.avatar_url||null,p_banner_url:input.banner_url||null}],report:['ms_library_daily_report',{p_report:input.report}],
   manifest:['ms_library_catalog_manifest',{p_since:input.since||'1970-01-01T00:00:00Z'}],export:['ms_library_catalog_delta',{p_since:'1970-01-01T00:00:00Z',p_offset:input.offset||0}]};
  operations.metadata_candidates=['ms_library_metadata_candidates',{p_shard:input.shard}];
  operations.metadata_save=['ms_library_save_metadata',{p_items:input.items}];
  operations.metadata_errors=['ms_library_metadata_errors',{p_ids:input.ids}];
  operations.metadata_report=['ms_library_metadata_report',{p_shard:input.shard,p_report:input.report}];
  operations.channel_languages=['ms_library_refresh_channel_languages',{}];
  operations.statistics_candidates=['ms_library_statistics_candidates',{p_shard:input.shard}];
  operations.statistics_save=['ms_library_save_statistics',{p_items:input.items}];
  const operation=operations[input.op];if(!operation)return new Response(null,{status:400});
  const r=await fetch(url+'/rest/v1/rpc/'+operation[0],{method:'POST',headers:{apikey:service,...(service.startsWith('eyJ')?{Authorization:'Bearer '+service}:{}),'Content-Type':'application/json'},body:JSON.stringify(operation[1]),signal:AbortSignal.timeout(20000)});
  if(!r.ok){const details=await r.json().catch(()=>({}));console.error(JSON.stringify({operation:input.op,code:details.code,message:String(details.message||'').slice(0,300)}));return Response.json({error:'Database operation failed',code:details.code,message:String(details.message||'').slice(0,300)},{status:502});}
  return new Response((await r.text())||'null',{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }catch{return new Response(null,{status:400});}
});
