import {recommendedVideos} from './recommendations.js?v=personalized-9';
export const TOPICS = ['Copilot', 'Microsoft 365', 'Power Platform', 'Fabric & Power BI', 'Azure & AI', '보안 & 관리', '개발 도구', 'Windows'];
const rules = [
 ['Copilot',/copilot|코파일럿/i],
 ['Microsoft 365',/microsoft\s*365|m365|office\s*365|sharepoint|teams|onenote|outlook|excel|powerpoint|onedrive|마이크로소프트\s*365|엑셀/i],
 ['Power Platform',/power\s*(platform|apps|automate|pages)|powerapps|dynamics\s*365|low.code|dataverse|파워\s*플랫폼/i],
 ['Fabric & Power BI',/\bfabric\b|power\s*bi|powerbi/i],
 ['Azure & AI',/\bazure\b|foundry|semantic kernel/i],
 ['보안 & 관리',/microsoft.{0,20}(security|compliance)|\bentra\b|\bintune\b|\bdefender\b|m365.{0,15}security/i],
 ['개발 도구',/github|visual studio|\.net\b|\bdotnet\b|microsoft developer/i],
 ['Windows',/\bwindows\b|surface/i],
];
export function classify(text) {return rules.filter(([,rule])=>rule.test(text)).map(([topic])=>topic);}
export function videoTitle(item){return !/[가-힣]/.test(item.title)&&item.title_ko&&item.title_ko!==item.title?`${item.title_ko} (${item.title})`:item.title;}
export function normalizeSearch(value=''){
 let s=String(value).normalize('NFKC').toLowerCase();
 for(const [pattern,word]of [
  [/코파일럿\s*스튜디오|copilot\s*studio/g,'copilotstudio'],[/코파일[럿롯]|copilot/g,'copilot'],
  [/마이크로소프트\s*365|microsoft\s*365|\bm365\b|\bms365\b|office\s*365|오피스\s*365/g,'microsoft365'],
  [/파워\s*플랫폼|power\s*platform/g,'powerplatform'],[/파워\s*앱스?|power\s*apps/g,'powerapps'],
  [/파워\s*오토메이트|power\s*automate/g,'powerautomate'],[/파워\s*비아이|파워\s*bi|power\s*bi/g,'powerbi'],
  [/팀즈|팀스|\bteams\b/g,'teams'],[/셰어포인트|쉐어포인트|sharepoint/g,'sharepoint'],[/애저|\bazure\b/g,'azure'],
  [/엑셀|\bexcel\b/g,'excel'],[/아웃룩|\boutlook\b/g,'outlook'],[/파워포인트|power\s*point/g,'powerpoint'],[/에이전트|\bagents?\b/g,'agent']
 ])s=s.replace(pattern,word);
 return s.replace(/[#()\[\]{}:;,!?·｜|/\\“”"'’‘_-]/g,' ').replace(/\s+/g,' ').trim();
}
const searchCache=new WeakMap();
export function searchItems(items,{query='',topic='',language='',kind='',channel='',savedOnly=false,saved={}}={}) {
 const terms=normalizeSearch(query).split(/\s+/).filter(Boolean);
 return items.filter(item=>{
  if(topic&&!item.topics.includes(topic)||language&&item.language!==language&&!(item.languages||[]).includes(language)||kind&&item.kind!==kind||channel&&item.channel_handle!==channel||savedOnly&&!saved[item.key])return false;
  const raw=[item.name,item.title_ko,item.title,item.handle,item.channel_name,item.description,...item.topics,...(item.hashtags||[])].filter(Boolean).join(' ');let indexed=searchCache.get(item);
  if(!indexed||indexed.raw!==raw){const text=normalizeSearch(raw);indexed={raw,text,compact:text.replace(/\s/g,'')};searchCache.set(item,indexed);}
  return terms.every(term=>indexed.text.includes(term)||indexed.compact.includes(term));
 });
}
export function sortItems(items,sort='recommended',options={}) {
 if(sort==='recommended'&&items.some(item=>item.title))return recommendedVideos(items,options);
 return [...items].sort((a,b)=>sort==='name'?(a.name||a.title_ko||a.title).localeCompare(b.name||b.title_ko||b.title,'ko'):sort==='newest'?(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0):sort==='popular'?(b.view_count??b.subscriber_count??b.views??0)-(a.view_count??a.subscriber_count??a.views??0):(b.rank||0)-(a.rank||0));
}
export function parseDuration(value='') {
 const m=value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
}
export function formatDuration(seconds) {if(!seconds)return '';const s=Math.round(seconds);return s>=3600?`${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
