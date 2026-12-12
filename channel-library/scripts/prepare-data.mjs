import fs from 'node:fs';
import {classify} from '../src/catalog.js';
const root=new URL('../',import.meta.url);
const all=JSON.parse(fs.readFileSync(new URL('data/subscriptions.json',root),'utf8'));
const official=new Set(['microsoft','microsoftfabric','microsoftcommunitylearning','events_msft','windows','microsoftkorea','microsoftdynamics365','microsoftsledcompliance','mspowerplatform','code','microsoftreactor','microsoftazure','surface','microsoftedu','microsoftlearn','microsoft.copilot','microsoftdeveloper','microsoftaiskills','microsoftsecurity','microsoftmechanics','github','microsoftwindowscommunity','microsoftresearch','dotnet','microsoft365']);
const preferred=['@bemypilot','@M365CopilotConnection','@CollaborationSimplified','@LisaCrosbie','@mspowerplatform','@MicrosoftCommunityLearning','@MikeTholfsen','@Microsoft.Copilot','@andersjensenorg','@DanielChristian19','@KevinStratvert','@MicrosoftKorea'];
const unique=[...new Map(all.map(c=>[c.handle.toLowerCase(),c])).values()];
const channels=unique.map((c,index)=>{
 const topics=classify(c.name+' '+c.handle+' '+c.description);
 if(official.has(c.handle.slice(1).toLowerCase())&&!topics.length)topics.push('Microsoft 365','Copilot','Azure & AI');
 return {...c,id:c.handle.toLowerCase(),key:'channel:'+c.handle.toLowerCase(),topics,language:/[가-힣]/.test(c.name+c.description)?'ko':'en',kind:official.has(c.handle.slice(1).toLowerCase())?'official':'community',rank:preferred.includes(c.handle)?1000-preferred.indexOf(c.handle):500-index,
 description:c.description.replace(/https?:\/\/\S+/g,'').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'').slice(0,600),
 subscriber_count:0};
}).filter(c=>c.topics.length);
fs.writeFileSync(new URL('data/channels.json',root),JSON.stringify(channels,null,2));
fs.writeFileSync(new URL('data/meta.json',root),JSON.stringify({captured_at:'2026-12-12',subscription_count:unique.length,channel_count:channels.length,classification:'채널 이름과 공개 소개를 바탕으로 자동 분류했습니다.'},null,2));
console.log(`Extracted ${unique.length} unique subscriptions; selected ${channels.length} Microsoft-related channels`);
