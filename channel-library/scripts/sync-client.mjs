import {readSyncJson} from './sync-http.mjs';
const endpoint='https://qghntdtpalrbcvdixcvk.supabase.co/functions/v1/library-daily-sync';
let token='',tokenUntil=0;
async function identity(){
 if(Date.now()<tokenUntil)return token;
 if(!process.env.ACTIONS_ID_TOKEN_REQUEST_URL||!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw Error('Run this task from the trusted GitHub Actions workflow');
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);url.searchParams.set('audience',endpoint);
 const r=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('OIDC token request failed');token=(await r.json()).value;tokenUntil=Date.now()+120000;return token;
}
export async function worker(op,args={}){
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await identity(),'Content-Type':'application/json'},body:JSON.stringify({op,...args}),signal:AbortSignal.timeout(35000)});
  if(r.ok)return readSyncJson(r);const details=await r.json().catch(()=>({}));if(r.status===403)tokenUntil=0;if(attempt===2)throw Error('Sync operation '+op+' failed (HTTP '+r.status+'): '+(details.code||'')+' '+(details.message||details.error||''));await new Promise(resolve=>setTimeout(resolve,2000*(attempt+1)));
 }
}
