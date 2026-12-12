import fs from 'node:fs';
const base=new URL('../data/',import.meta.url);
const channels=JSON.parse(fs.readFileSync(new URL('channels.json',base),'utf8'));
const subscriptions=fs.existsSync(new URL('subscriptions.json',base))?JSON.parse(fs.readFileSync(new URL('subscriptions.json',base),'utf8')):[];
const original=new Map(subscriptions.map(c=>[c.handle.toLowerCase(),c]));
const officialMore=new Set(['@MicrosoftPowerAutomate','@MicrosoftPowerApps','@MicrosoftCopilotStudio','@MicrosoftTeams','@MicrosoftPowerBI','@MSFTMechanics','@Microsoft365Developer','@WindowsInsiderProgramOfficial','@MicrosoftAustralia','@MicrosoftSecurityCommunity','@MicrosoftDynamics365BC']);
function count(value){const n=Number(value.replace(/[^\d.]/g,''));return Math.round(n*(value.includes('만')?10000:value.includes('천')?1000:1));}
for(const c of channels){const raw=original.get(c.id);if(raw?.subscribers){c.subscribers=raw.subscribers;c.subscriber_count=count(raw.subscribers);}if(officialMore.has(c.handle))c.kind='official';}
const byId=new Map(channels.map(c=>[c.id,c]));
const videos=JSON.parse(fs.readFileSync(new URL('videos.json',base),'utf8'));
for(const v of videos){const c=byId.get(v.channel_id);v.kind=c.kind;const m=v.published_label?.match(/([\d.]+)\s*(s|m|h|d|w|mo|y|second|minute|hour|day|week|month|year)s?\s+ago/i);if(m&&!v.published_at){const unit=m[2].toLowerCase();const days=unit==='s'||unit==='second'?1/86400:unit==='m'||unit==='minute'?1/1440:unit==='h'||unit==='hour'?1/24:unit==='d'||unit==='day'?1:unit==='w'||unit==='week'?7:unit==='mo'||unit==='month'?30:365;v.published_at=new Date(Date.parse(v.captured_at)-Number(m[1])*days*86400000).toISOString();v.published_at_estimated=true;}v.views=Number((v.views_label||'').replace(/[^\d.]/g,''))*((v.views_label||'').includes('K')?1000:(v.views_label||'').includes('M')?1000000:1);}
fs.writeFileSync(new URL('channels.json',base),JSON.stringify(channels,null,2));
fs.writeFileSync(new URL('videos.json',base),JSON.stringify(videos,null,2));
console.log(`Finalized ${channels.length} channels (${channels.filter(c=>c.kind==='official').length} official), ${videos.length} videos`);
