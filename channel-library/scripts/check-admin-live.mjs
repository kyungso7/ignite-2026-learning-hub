import fs from 'node:fs';
const config=JSON.parse(fs.readFileSync(new URL('../config.public.json',import.meta.url),'utf8'));
const request=async(name,args={})=>{const response=await fetch(`${config.url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(30000)});return {status:response.status,data:await response.json()};};
const catalog=await request('ms_library_catalog_page',{p_limit:1});if(catalog.status!==200||!Array.isArray(catalog.data.channels)||catalog.data.videos.length!==1)throw new Error('Public catalog API failed');
for(const fn of ['ms_library_admin_status','ms_library_admin_channels','ms_library_admin_videos','ms_library_admin_shorts','ms_library_admin_requests','ms_library_my_requests','ms_library_admin_members']){const result=await request(fn);if(![401,403].includes(result.status))throw new Error(`Anonymous private endpoint unexpectedly accessible: ${fn}, HTTP ${result.status}`);}
console.log(JSON.stringify({public_channels:catalog.data.channels.length,public_videos:catalog.data.total,anonymous_admin_access:'denied'},null,2));
