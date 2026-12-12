const names=new Intl.DisplayNames(['ko'],{type:'language'});
export const CHANNEL_LANGUAGES=['ko','en','ja','de','es','nl','pt','th','fi','hi','ta','it','fr','pl','da','no','sq','zh','ru','ar','id','vi','tr','mul','zxx','und'];
export function normalizeLanguage(value){
 if(typeof value!=='string'||!value.trim())return 'und';
 try{const code=Intl.getCanonicalLocales(value.trim().replaceAll('_','-'))[0].split('-')[0];return /^[a-z]{2,3}$/.test(code)?code:'und';}catch{return 'und';}
}
export function languageName(value){const code=normalizeLanguage(value);if(code==='und')return '언어 미확인';if(code==='mul')return '다국어';if(code==='zxx')return '음성 언어 없음';try{const name=names.of(code);return name&&name!==code?name:`기타 (${code})`;}catch{return '언어 미확인';}}
export function languageOptions(items=[],selected=''){
 const codes=new Set(['ko','en','ja']);for(const item of items){codes.add(normalizeLanguage(item.language));for(const c of item.languages||[])codes.add(normalizeLanguage(c));}if(selected)codes.add(normalizeLanguage(selected));
 return [...codes].sort((a,b)=>{const order=['ko','en','ja'];const ai=order.indexOf(a),bi=order.indexOf(b);if(ai!==-1||bi!==-1)return (ai===-1?99:ai)-(bi===-1?99:bi);if(a==='und'||b==='und')return a==='und'?1:-1;return languageName(a).localeCompare(languageName(b),'ko');}).map(code=>({code,name:languageName(code)}));
}
