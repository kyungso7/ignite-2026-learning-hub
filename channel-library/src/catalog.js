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
export function searchItems(items,{query='',topic='',language='',kind='',channel='',savedOnly=false,saved={}}={}) {
 const terms=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 return items.filter(item=>(!topic||item.topics.includes(topic))&&(!language||item.language===language)&&(!kind||item.kind===kind)&&(!channel||item.channel_handle===channel)&&(!savedOnly||saved[item.key])&&terms.every(term=>[item.name,item.title,item.handle,item.channel_name,item.description,...item.topics].filter(Boolean).join(' ').toLocaleLowerCase().includes(term)));
}
export function sortItems(items,sort='recommended') {
 return [...items].sort((a,b)=>sort==='name'?(a.name||a.title).localeCompare(b.name||b.title,'ko'):sort==='newest'?(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0):sort==='popular'?(b.subscriber_count||b.views||0)-(a.subscriber_count||a.views||0):(b.rank||0)-(a.rank||0));
}
export function parseDuration(value='') {
 const m=value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
}
export function formatDuration(seconds) {if(!seconds)return '';const s=Math.round(seconds);return s>=3600?`${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
