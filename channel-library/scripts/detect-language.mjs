import {francAll} from 'franc-min';
import {normalizeLanguage} from '../src/languages.js';
export function detectLanguage(snippet){
 for(const [field,source] of [['defaultAudioLanguage','youtube-audio'],['defaultLanguage','youtube-text']]){const language=normalizeLanguage(snippet[field]);if(language!=='und')return {language,language_source:source};}
 const text=((snippet.title||'')+'\n'+(snippet.description||'')).normalize('NFKC').replace(/https?:\/\/\S+|#[\p{L}\p{M}\p{N}_]+/gu,' ').replace(/```[\s\S]*?```/g,' ').slice(0,2400);
 const letters=[...text.matchAll(/\p{L}/gu)].length;
 for(const [language,pattern,min] of [['ko',/\p{Script=Hangul}/gu,8],['ja',/[\p{Script=Hiragana}\p{Script=Katakana}]/gu,6],['th',/\p{Script=Thai}/gu,8]]){const count=[...text.matchAll(pattern)].length;if(count>=min&&count/Math.max(letters,1)>.15)return {language,language_source:'text-script'};}
 if(letters>=120){const result=francAll(text,{minLength:100});if(result[0]?.[0]!=='und'&&result[0]?.[1]===1&&(!result[1]||1-result[1][1]>=.12)){const language=normalizeLanguage(result[0][0]);if(language!=='und')return {language,language_source:'text-detected'};}}
 return {language:'und',language_source:'unknown'};
}
