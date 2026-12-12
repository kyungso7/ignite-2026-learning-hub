export const audience='https://qghntdtpalrbcvdixcvk.supabase.co/functions/v1/library-daily-sync';
const issuer='https://token.actions.githubusercontent.com';
const workflow='kyungso7/ignite-2026-learning-hub/.github/workflows/channel-library-daily.yml@refs/heads/main';
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const json=s=>JSON.parse(new TextDecoder().decode(decode(s)));
let cachedKeys=null,keysUntil=0;
export function validateClaims(p,now=Date.now()/1000){
 if(p.iss!==issuer||p.aud!==audience||p.repository_id!=='1486790709'||p.repository_owner_id!=='290883013'||p.repository!=='kyungso7/ignite-2026-learning-hub'||p.ref!=='refs/heads/main'||p.workflow_ref!==workflow||!['schedule','workflow_dispatch','push'].includes(p.event_name)||!/^\d+$/.test(p.run_id||'')||!Number.isFinite(p.exp)||!Number.isFinite(p.iat)||p.exp<=now-15||p.iat>now+15||p.exp-p.iat>900||(p.nbf&&p.nbf>now+15))throw new Error('Untrusted workflow');
 return p;
}
export async function verifyWorkflow(token,{fetchKeys=async()=>{
 if(!cachedKeys||Date.now()>keysUntil){const r=await fetch(issuer+'/.well-known/jwks',{signal:AbortSignal.timeout(5000)});if(!r.ok)throw new Error('Key lookup failed');cachedKeys=(await r.json()).keys;keysUntil=Date.now()+300000;}return cachedKeys;
}}={}){
 if(typeof token!=='string'||token.length>16000)throw new Error('Invalid token');
 const parts=token.split('.');if(parts.length!==3)throw new Error('Invalid token');const header=json(parts[0]);
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw new Error('Invalid algorithm');
 const keys=await fetchKeys(),jwk=keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&k.use==='sig');if(!jwk)throw new Error('Unknown signing key');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))throw new Error('Invalid signature');
 return validateClaims(json(parts[1]));
}
