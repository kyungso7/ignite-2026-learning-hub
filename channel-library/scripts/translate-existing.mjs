import fs from 'node:fs';import {translateTitles} from './title-translator.mjs';
const channels=new Map(JSON.parse(fs.readFileSync('data/channels.json')).map(c=>[c.id,c]));
const videos=[...new Map(['data/videos.json','data/shorts.json'].flatMap(file=>JSON.parse(fs.readFileSync(file))).map(v=>[v.id,v])).values()];
const file='test-results/translations.json',saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):[],done=new Map(saved.map(v=>[v.id,v]));
const pending=videos.filter(v=>channels.get(v.channel_id)?.language==='en'&&/[A-Za-z]/.test(v.title)&&!/[가-힣]/.test(v.title)&&done.get(v.id)?.title_original!==v.title);
console.log('Existing titles to translate: '+pending.length);
const result=await translateTitles(pending,{save:async rows=>{for(const row of rows)done.set(row.id,row);if(done.size%200===0)fs.writeFileSync(file,JSON.stringify([...done.values()]));},progress:r=>{if(r.translated%1000===0)console.log('Translated '+r.translated+'/'+pending.length);}});
fs.writeFileSync(file,JSON.stringify([...done.values()]));console.log(JSON.stringify({...result,total_saved:done.size,pending:pending.length-result.translated}));
