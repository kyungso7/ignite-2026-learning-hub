const fs=require('node:fs');
const all=JSON.parse(fs.readFileSync('data/shorts.json','utf8'));
const start=Number(process.argv[2]||0);if(!Number.isSafeInteger(start)||start<0)throw new Error('Invalid batch');
const json=JSON.stringify(all.slice(start,start+500)).replaceAll("'","''");
process.stdout.write(`insert into public.ms_library_videos(id,channel_id,data) select x->>'id',x->>'channel_id',x from jsonb_array_elements('${json}'::jsonb) x join public.ms_library_channels c on c.id=x->>'channel_id' on conflict(id) do update set data=public.ms_library_videos.data||excluded.data,channel_id=excluded.channel_id,updated_at=now();`);
