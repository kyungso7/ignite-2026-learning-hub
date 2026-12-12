import {deliverBatch} from './mail.js';

Deno.serve(async(request: Request)=>{
 if(request.method!=='POST')return new Response(null,{status:405});
 const worker=request.headers.get('x-library-worker')||'';
 if(!/^[a-f0-9-]{72}$/i.test(worker))return new Response(null,{status:403});
 const resend=Deno.env.get('RESEND_API_KEY');
 const url=Deno.env.get('SUPABASE_URL');
 const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default;
 if(!resend||!url||!service)return new Response(null,{status:503});
 const lease=crypto.randomUUID();
 const rpc=(name:string,payload:unknown)=>fetch(url+'/rest/v1/rpc/'+name,{
  method:'POST',headers:{apikey:service,...(service.startsWith('eyJ')?{Authorization:'Bearer '+service}:{}),'Content-Type':'application/json'},
  body:JSON.stringify(payload),signal:AbortSignal.timeout(6000),
 });
 try{
  const claimed=await rpc('ms_library_claim_request_mail',{p_worker:worker,p_lease:lease});
  if(!claimed.ok)return new Response(null,{status:claimed.status===403?403:502});
  const result=await deliverBatch(await claimed.json(),{
   send:async(payload:unknown,key:string)=>{
    const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(payload),signal:AbortSignal.timeout(6000)});
    if(!r.ok)throw new Error('Resend HTTP '+r.status);return (await r.json()).id;
   },
   finish:async(id:string,error:string|null,providerId:string|null)=>{
    const r=await rpc('ms_library_finish_request_mail',{p_id:id,p_lease:lease,p_error:error,p_provider_id:providerId});return r.ok&&(await r.json())===true;
   },
  });
  return Response.json(result);
 }catch{return new Response(null,{status:502});}
});
