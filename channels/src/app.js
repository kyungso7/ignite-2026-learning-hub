import {hasVerifiedEmail} from './auth.js?v=guide-10';
import {interestProfile} from './recommendations.js?v=guide-10';
import {languageName,languageOptions,normalizeLanguage} from './languages.js?v=guide-10';
import {TOPICS,searchItems,sortItems,videoTitle} from './catalog.js?v=guide-10';
import {loadLiveCatalog} from './live-catalog.js?v=channel-address-11';
import {createAdmin} from './admin.js?v=guide-10';
import {createRequests} from './requests.js?v=guide-10';
const $=id=>document.getElementById(id);
const catalogBase=new URL(document.documentElement.dataset.catalogBase||'./',location.href);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=x=>Number(x).toLocaleString('ko-KR');
let catalog={channels:[],videos:[],meta:{}};
let view='channels',mode='channels',page=1,topic='',user=null,cloud=null,personal={},cloudLoading=false,generation=0,activeItem=null;
let dirty=new Map(),writeQueue=Promise.resolve(),toastTimer;
const guestKey='copilot-channel-library-guest-v1';
const pageSize=24;
const byKey=new Map();
let emailForCode='',pendingFavorite=null;
let catalogReady=false,catalogError='',catalogRevision=0,publicCloud=null,authReady=false,fullCatalogLoad=null;
let helpPage=null,helpLoad=null;
document.querySelector('.skip').addEventListener('click',event=>{if(view==='help'&&$('helpTitle')){event.preventDefault();$('helpTitle').focus();}});
function renderHelp(){
 if(helpPage){helpPage.render();return;}
 if(helpLoad)return;
 if(!document.getElementById('helpStyles')){const style=document.createElement('link');style.id='helpStyles';style.rel='stylesheet';style.href='./src/help.css?v=guide-10';document.head.append(style);}
 helpLoad=import('./help.js?v=library-address-12').then(({createHelp})=>{helpPage=createHelp({panel:$('helpPanel'),openAccount:()=>openDialog('accountDialog')});helpPage.render();}).catch(()=>{helpLoad=null;$('helpPanel').innerHTML='<div class="empty"><h1 id="helpTitle">이용 안내를 불러오지 못했습니다.</h1><p>연결 상태를 확인한 뒤 다시 시도해 주세요.</p><button class="btn" id="retryHelp">다시 불러오기</button></div>';$('retryHelp').onclick=renderHelp;});
}
const admin=createAdmin({getClient:()=>cloud,getUser:()=>user,toast,openAccount:()=>openDialog('accountDialog'),onCatalogChanged:()=>refreshCatalog(),onPermissionChanged:()=>{if(view!=='admin')render();}});
const requests=createRequests({getClient:()=>cloud,getUser:()=>user,toast,openAccount:()=>openDialog('accountDialog')});
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200);}
function readGuest({includeSaved=false}={}){try{const value=JSON.parse(localStorage.getItem(guestKey)||'{}');if(!value||typeof value!=='object'||Array.isArray(value))return {};return Object.fromEntries(Object.entries(value).filter(([k,v])=>/^(channel:@.{1,150}|video:[\w-]{11})$/.test(k)&&v&&typeof v==='object').map(([k,v])=>[k,{saved:includeSaved&&!!v.saved,completed:!!v.completed,notes:typeof v.notes==='string'?v.notes.slice(0,5000):''}]));}catch{return {};}}
function persistGuest(){try{const legacy=readGuest({includeSaved:true});localStorage.setItem(guestKey,JSON.stringify(Object.fromEntries(Object.entries(personal).map(([key,value])=>[key,{...value,saved:legacy[key]?.saved||false}]))));return true;}catch{toast('브라우저 저장 공간을 사용할 수 없습니다. 로그인해 동기화해 주세요.');return false;}}
function openDialog(id){if(!$(id).open)$(id).showModal();}
function closeDialog(id){$(id).close();if(id==='detailDialog'){$('detailContent').replaceChildren();activeItem=null;}}
for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',()=>closeDialog(b.dataset.close));
$('detailDialog').addEventListener('close',()=>{$('detailContent').replaceChildren();activeItem=null;});
$('accountDialog').addEventListener('close',()=>{pendingFavorite=null;});
function stateFor(item){return personal[item.key]||{saved:false,completed:false,notes:''};}
function writeStatus(){if(!$('syncStatus'))return;$('syncStatus').textContent=cloudLoading?'학습 기록을 불러오는 중입니다.':dirty.size?`아직 동기화하지 못한 항목 ${dirty.size}개`:'학습 기록이 Supabase에 저장되어 있습니다.';$('retrySync').hidden=!dirty.size;}
async function saveRemote(key,value,expectedUser,expectedGeneration){
 if(!cloud||!expectedUser||generation!==expectedGeneration||user?.id!==expectedUser)return;
 try{
  const {error,status}=await cloud.from('ms_library_state').upsert({user_id:expectedUser,item_key:key,saved:!!value.saved,completed:!!value.completed,notes:value.notes||'',updated_at:new Date().toISOString()},{onConflict:'user_id,item_key'});
  if(error){if(value.saved&&(status===401||status===403||error.code==='42501')){if(generation===expectedGeneration){dirty.delete(key);await loadUser(null);$('authMessage').textContent='즐겨찾기를 저장하려면 이메일 인증 후 다시 로그인해 주세요.';openDialog('accountDialog');}return;}throw error;}
  if(generation===expectedGeneration&&dirty.get(key)===value)dirty.delete(key);
 }catch{if(generation===expectedGeneration)toast('서버에 저장하지 못했습니다. 계정 메뉴에서 다시 시도해 주세요.');}
 if(generation===expectedGeneration)writeStatus();
}
function queueWrite(key,value){const uid=user?.id;const gen=generation;dirty.set(key,value);writeStatus();writeQueue=writeQueue.then(()=>saveRemote(key,value,uid,gen));}
function changeState(item,patch){
 if(!authReady){toast('계정 정보를 확인하고 있습니다. 잠시 후 다시 시도해 주세요.');return false;}
 if(Object.hasOwn(patch,'saved')&&!hasVerifiedEmail(user)){
  pendingFavorite={key:item.key};if($('detailDialog').open)closeDialog('detailDialog');$('authMessage').textContent='즐겨찾기는 이메일 인증 후 로그인하면 이용할 수 있습니다. 로그인하면 선택한 항목이 저장됩니다.';openDialog('accountDialog');$('email').focus();return false;
 }

 if(cloudLoading){toast('계정 기록을 불러온 뒤 다시 시도해 주세요.');return false;}
 personal[item.key]={...stateFor(item),...patch};
 if(user)queueWrite(item.key,personal[item.key]);else persistGuest();
 render();return true;
}
function saveButton(item){const saved=stateFor(item).saved;return `<button class="save-button" ${authReady?'':'disabled'} data-save="${esc(item.key)}" aria-pressed="${saved}" aria-label="${esc(item.name||item.title)} ${saved?'저장 해제':'저장'}">${saved?'★':'☆'}</button>`;}
function tags(item){return `<div class="tags">${item.topics.slice(0,3).map((t,i)=>`<span class="tag ${i===0?'lime':''}">${esc(t)}</span>`).join('')}</div>`;}
function hashtagList(item,limit=Infinity){const all=(item.hashtags||[]).filter(t=>typeof t==='string');return all.length?`<div class="video-hashtags" aria-label="영상 해시태그">${all.slice(0,limit).map(t=>`<button type="button" data-hashtag="${esc(t)}">#${esc(t)}</button>`).join('')}${all.length>limit?`<span>+${all.length-limit}</span>`:''}</div>`:'';}
function initials(name){return name.replace(/^Microsoft\s*/,'MS ').split(/\s+/).slice(0,2).map(s=>s.slice(0,1)).join('').slice(0,3);}
function isYouTubeAvatar(value){try{const u=new URL(value);return u.protocol==='https:'&&['yt3.googleusercontent.com','yt3.ggpht.com'].includes(u.hostname);}catch{return false;}}
function inlineAdmin(item){if(!admin.isAdmin())return '';const name=item.title?videoTitle(item):item.name;return `<div class="quick-admin-controls"><span>관리자</span><button class="btn" data-inline-admin="hide" data-item="${esc(item.key)}" aria-label="${esc(name)} 숨김">숨김</button><button class="btn danger" data-inline-admin="delete" data-item="${esc(item.key)}" aria-label="${esc(name)} 삭제">삭제</button></div>`;}
function channelCard(c){const count=(c.video_count??catalog.videos.filter(v=>v.channel_id===c.id).length);return `<article class="card channel-card"><div class="card-top ${isYouTubeAvatar(c.banner_url)?'has-channel-banner':''}">${isYouTubeAvatar(c.banner_url)?`<img class="channel-banner" src="${esc(c.banner_url)}" alt="${esc(c.name)} 채널 배너" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}<span class="card-mark"><span>${esc(initials(c.name))}</span>${isYouTubeAvatar(c.avatar_url)?`<img class="channel-avatar" src="${esc(c.avatar_url)}" alt="${esc(c.name)} 채널 로고" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</span><span class="mini-type">${c.kind==='official'?'MICROSOFT OFFICIAL':'COMMUNITY CREATOR'}</span></div>${saveButton(c)}<div class="card-body"><div class="channel-title"><h3>${esc(c.name)}</h3>${c.kind==='official'?'<span class="official-check" aria-label="공식 채널">✦</span>':''}</div><p class="handle">${esc(c.handle)}</p><p class="description">${esc(c.description||'이 채널에서 Microsoft 기술과 새로운 아이디어를 만나보세요.')}</p>${tags(c)}<p class="card-meta">${languageName(c.language)} <span aria-hidden="true">·</span> 수집 영상 ${number(count)}개</p><div class="card-bottom"><button class="btn" data-detail="${esc(c.key)}">채널 살펴보기 ↗</button><a class="external" href="${esc(c.url)}" target="_blank" rel="noopener">YouTube ↗</a></div>${inlineAdmin(c)}</div></article>`;}
function videoMetrics(v){const views=Number.isSafeInteger(v.view_count)?'조회수 '+number(v.view_count):v.views_label||'';return [views,Number.isSafeInteger(v.like_count)?'좋아요 '+number(v.like_count):''].filter(Boolean).join(' · ');}
function videoCard(v){return `<article class="card video-card ${v.format==='short'?'short-card':''}"><button class="video-thumb" data-detail="${esc(v.key)}" aria-label="${esc(videoTitle(v))} 상세 보기"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true"><span class="play" aria-hidden="true">▶</span>${v.format==='short'?'<span class="duration">SHORTS</span>':v.duration?`<span class="duration">${esc(v.duration)}</span>`:''}</button><div class="card-body"><p class="handle">${esc(v.channel_name)}</p><h3>${esc(videoTitle(v))}</h3><p class="card-meta">${esc(languageName(v.language))} · ${esc(v.published_label||'업로드일 미제공')} ${videoMetrics(v)?'· '+esc(videoMetrics(v)):''}</p>${tags(v)}${hashtagList(v,4)}<div class="card-bottom"><button class="btn" data-detail="${esc(v.key)}">영상 보기 ▷</button>${stateFor(v).completed?'<span class="completed">✓ 시청 완료</span>':''}${saveButton(v)}</div>${inlineAdmin(v)}</div></article>`;}
function readFilters(){return {query:$('query').value,topic,language:$('language').value,kind:$('kind').value,channel:mode!=='channels'?$('channelFilter').value:''};}
function updateUrl(){const params=new URLSearchParams();const f=readFilters();for(const [k,v]of Object.entries(f))if(v)params.set(k,v);if(view==='saved'&&mode!=='channels')params.set('mode',mode);if($('sort').value!=='recommended')params.set('sort',$('sort').value);const hash='#'+view+(params.size?'?'+params:'');history.replaceState(null,'',hash);}
function setLanguageOptions(selected=$('language').value){
 const items=mode==='channels'?catalog.channels:catalog.videos.filter(v=>mode==='shorts'?v.format==='short':v.format!=='short');
 const available=mode==='channels'?[]:Object.keys(mode==='shorts'?catalog.meta.shorts_languages||{}:catalog.meta.video_languages||{}).map(language=>({language}));
 const options=languageOptions([...items,...available],selected);$('language').replaceChildren();for(const l of [{code:'',name:'모든 언어'},...options]){const o=document.createElement('option');o.value=l.code;o.textContent=l.name;$('language').append(o);}$('language').value=selected?normalizeLanguage(selected):'';
}
function parseRoute(){const [name,qs='']=location.hash.slice(1).split('?');view=['channels','videos','shorts','saved','admin','requests','help'].includes(name)?name:'channels';if(['admin','requests','help'].includes(view)){render();return;}const p=new URLSearchParams(qs);mode=view==='saved'?(['videos','shorts'].includes(p.get('mode'))?p.get('mode'):'channels'):view;topic=TOPICS.includes(p.get('topic'))?p.get('topic'):'';$('query').value=p.get('query')||'';setLanguageOptions(p.get('language')||'');$('kind').value=['official','community'].includes(p.get('kind'))?p.get('kind'):'';$('channelFilter').value=p.get('channel')||'';$('sort').value=['name','newest','popular'].includes(p.get('sort'))?p.get('sort'):'recommended';page=1;render();}
function render(){
 const adminView=view==='admin';
 const requestView=view==='requests';
 const helpView=view==='help';
 for(const section of document.querySelectorAll('main>.hero,main>.stats,main>.browse,main>.bottom-note'))section.hidden=adminView||requestView||helpView;
 $('adminPanel').hidden=!adminView;
 $('requestsPanel').hidden=!requestView;
 $('helpPanel').hidden=!helpView;
 document.querySelectorAll('nav [data-view]').forEach(a=>a.setAttribute('aria-current',a.dataset.view===view?'page':'false'));
 if(adminView){admin.render();return;}
 if(requestView){requests.render();return;}
 if(helpView){renderHelp();return;}
 if(!catalogReady){$('resultCount').textContent=catalogError?'카탈로그 연결 실패':'공개 목록을 불러오는 중입니다.';$('results').innerHTML=catalogError?'<div class="empty"><h3>라이브러리를 불러오지 못했습니다.</h3><p>연결 상태를 확인하고 새로고침해 주세요.</p><button class="btn" id="reload">다시 불러오기</button></div>':'<div class="loading">공개 목록을 불러오고 있습니다.</div>';$('pagination').replaceChildren();if($('reload'))$('reload').onclick=()=>refreshCatalog().catch(()=>{});return;}
 setLanguageOptions();
 const isSaved=view==='saved';const isVideo=mode!=='channels';const isShort=mode==='shorts';$('results').classList.toggle('shorts-grid',isShort);
 document.querySelectorAll('nav [data-view]').forEach(a=>a.setAttribute('aria-current',a.dataset.view===view?'page':'false'));
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('sectionEyebrow').textContent=isSaved?'CURATE YOUR LEARNING':isShort?'EXPLORE THE SHORTS LIBRARY':isVideo?'EXPLORE THE VIDEO LIBRARY':'DISCOVER YOUR CHANNELS';
 $('browseTitle').textContent=isSaved?'나만의 배움을 모아두세요.':isShort?'짧게 만나고, 배움을 넓혀보세요.':isVideo?'다음 배움이 될 영상을 찾아보세요.':'어떤 채널을 찾고 계세요?';
 $('sectionDescription').textContent=isSaved?(user?'저장한 채널, 영상과 학습 기록이 계정에 연결됩니다.':'이 브라우저에 저장한 항목입니다. 로그인하면 기기 간 동기화할 수 있습니다.'):isShort?'등록 채널의 쇼츠를 주제별로 찾고, 세로 화면으로 시청하세요.':isVideo?'여러 채널의 영상을 한곳에서 검색하고 학습을 이어가세요.':'주제와 관심사로 나에게 맞는 채널을 찾아보세요.';
 $('channelFilterLabel').hidden=!isVideo;$('saveFilterLabel').hidden=!isSaved;
 $('sort').querySelector('[value="newest"]').disabled=!isVideo;
 const savedVideoPending=catalog.partial&&Object.entries(personal).some(([key,s])=>key.startsWith('video:')&&s.saved);$('savedCount').textContent=cloudLoading||savedVideoPending?'…':number(Object.entries(personal).filter(([key,s])=>byKey.has(key)&&s.saved).length);if(savedVideoPending)ensureFullCatalog();
 $('topics').innerHTML=['',...TOPICS].map(t=>`<button type="button" data-topic="${esc(t)}" aria-pressed="${t===topic}">${esc(t||'전체 주제')}</button>`).join('');
 if(catalog.partial&&isVideo){ensureFullCatalog();if(isSaved||page>1||Object.values(readFilters()).some(Boolean)||$('sort').value!=='recommended'){$('resultCount').textContent='전체 목록을 준비하고 있습니다.';$('results').innerHTML='<div class="loading">검색할 영상 목록을 불러오는 중입니다.</div>';$('pagination').replaceChildren();updateUrl();return;}}
 let items=searchItems(isVideo?catalog.videos.filter(v=>isShort?v.format==='short':v.format!=='short'):catalog.channels,readFilters());
 if(isSaved)items=items.filter(i=>{const s=stateFor(i);return $('saveFilter').value==='completed'?s.completed:$('saveFilter').value==='all'?(s.saved||s.completed||s.notes):s.saved;});
 let sort=$('sort').value;
 if(sort==='newest'&&!isVideo)sort='recommended';
 const profile=isVideo&&hasVerifiedEmail(user)&&!cloudLoading?interestProfile(catalog,personal):null;
 $('recommendationNote').hidden=!isVideo||sort!=='recommended';$('recommendationNote').textContent=profile?.signals?'내 추천 · 이 사이트의 즐겨찾기·시청 완료에서 파악한 관심 채널·주제와 조회수·좋아요 반응·최신성을 반영합니다. 시청 완료한 영상은 우선순위를 낮춥니다.':'추천 기준 · 조회수·좋아요 반응·최신성을 반영합니다. 로그인 후 즐겨찾기·시청 완료 기록이 쌓이면 관심사에 맞춰 추천합니다.';
 if(catalog.partial&&isVideo&&sort==='recommended')$('recommendationNote').textContent+=' 전체 영상이 준비되면 추천 순서를 갱신합니다.';
 items=sortItems(items,sort,{profile});
 const total=catalog.partial&&isVideo?Number(isShort?catalog.meta.shorts_count:catalog.meta.longform_count):items.length;
 if(catalog.partial&&isVideo&&total>0&&!items.length){$('resultCount').textContent='전체 목록을 준비하고 있습니다.';$('results').innerHTML='<div class="loading">검색할 영상 목록을 불러오는 중입니다.</div>';$('pagination').replaceChildren();updateUrl();return;}
 const pages=Math.max(1,Math.ceil(total/pageSize));page=Math.min(page,pages);
 $('resultCount').innerHTML=`${isShort?'쇼츠':isVideo?'영상':'채널'} <b>${number(total)}</b>개 ${total?`<span>· ${number((page-1)*pageSize+1)}–${number(Math.min(page*pageSize,total,catalog.partial&&isVideo?items.length:total))}</span>`:''}`;
 const selected=catalog.channels.find(c=>c.handle===$('channelFilter').value);
 $('contextNote').hidden=!(selected&&isVideo)||isSaved;
 $('contextNote').textContent=selected?`${selected.name} 채널의 수집 영상을 보고 있습니다. 필터 초기화로 전체 영상을 볼 수 있습니다.`:'';
 $('results').innerHTML=items.length?items.slice((page-1)*pageSize,page*pageSize).map(isVideo?videoCard:channelCard).join(''):`<div class="empty"><h3>${isSaved?'아직 모아둔 항목이 없어요.':'검색 결과가 없습니다.'}</h3><p>${isSaved?'관심 있는 채널이나 영상의 ☆ 버튼을 눌러 저장해 보세요.':'다른 키워드로 검색하거나 선택한 필터를 바꿔보세요.'}</p><button class="btn" data-empty-reset>${isSaved?'채널 찾으러 가기':'필터 초기화'}</button></div>`;
 const range=[...new Set([1,...Array.from({length:5},(_,i)=>page+i-2).filter(n=>n>1&&n<pages),pages])].sort((a,b)=>a-b);
 $('pagination').innerHTML=catalog.partial&&isVideo?'<span class="small muted">전체 목록을 준비하는 중입니다.</span>':pages>1?`<button data-page="${page-1}" aria-label="이전 페이지" ${page===1?'disabled':''}>←</button>${range.map((n,i)=>(i&&n-range[i-1]>1?'<span>…</span>':'')+`<button data-page="${n}" aria-label="${n} 페이지" ${n===page?'aria-current="page"':''}>${n}</button>`).join('')}<button data-page="${page+1}" aria-label="다음 페이지" ${page===pages?'disabled':''}>→</button>`:'';
 updateUrl();
}
function resetFilters(){topic='';for(const id of ['query','language','kind','channelFilter'])$(id).value='';page=1;render();}
function showChannelVideos(c){closeDialog('detailDialog');mode='videos';view='videos';resetFilters();$('channelFilter').value=c.handle;render();$('browseTitle').scrollIntoView({block:'start',behavior:'smooth'});}
async function showDetail(item){
 if(!item)return;
 if(item.title){try{const {data,error}=await (publicCloud||cloud).rpc('ms_library_video_detail',{p_id:item.id});if(error||!data)throw new Error();item={...item,description:data.description||'',hashtags:data.hashtags||item.hashtags||[]};}catch{toast('영상 정보를 확인하지 못했습니다. 목록을 새로고침해 주세요.');return;}}

 activeItem=item;const isVideo=!!item.title;const s=stateFor(item);
 $('detailDialog').classList.toggle('short-detail',item.format==='short');$('detailType').textContent=item.format==='short'?'SHORTS LEARNING SPACE':isVideo?'VIDEO LEARNING SPACE':'CHANNEL SPOTLIGHT';
 $('detailContent').innerHTML=`<h2 id="detailTitle">${esc(item.title?videoTitle(item):item.name)}</h2><p class="muted">${esc(isVideo?item.channel_name:item.handle)} · ${item.kind==='official'?'공식 채널':'커뮤니티'}</p>${tags(item)}${isVideo?'<div class="player" id="player"></div><aside class="language-help" aria-label="한국어 시청 안내"><h3>한국어로 시청하기</h3><p><b>자막</b> · 재생기 설정 ⚙️ → 자막 → 한국어. 한국어가 없으면 자막 → 자동 번역 → 한국어를 선택하세요.</p><p><b>더빙 음성</b> · 설정 ⚙️ → 오디오 트랙 → 한국어를 선택하세요.</p><p class="small muted">자막·자동 번역·한국어 오디오 트랙은 해당 영상에서 제공되는 경우에 사용할 수 있습니다. 메뉴가 보이지 않으면 아래 ‘YouTube에서 열기’에서 확인해 주세요.</p></aside>':''}${isVideo?hashtagList(item):''}<p class="detail-description">${esc(item.description|| (isVideo?'원본 영상에서 자세한 설명과 자료를 확인할 수 있습니다.':'공개 채널에서 더 많은 콘텐츠와 소식을 확인하세요.'))}</p><div class="actions"><button class="btn ${s.saved?'accent':''}" id="detailSave" ${authReady?'':'disabled'} aria-pressed="${s.saved}">${s.saved?'★ 저장됨':'☆ 라이브러리에 저장'}</button>${isVideo?`<button class="btn" id="detailComplete" aria-pressed="${s.completed}">${s.completed?'✓ 시청 완료':'시청 완료로 표시'}</button>`:'<button class="btn accent" id="channelVideos">이 채널 영상 보기 ▷</button><button class="btn" id="channelShorts">이 채널 쇼츠 보기 ▷</button>'}<a class="btn" href="${esc(item.url)}" target="_blank" rel="noopener">YouTube에서 열기 ↗</a></div><label class="notes-label" for="itemNotes">나의 학습 메모</label><textarea id="itemNotes" maxlength="5000" placeholder="기억하고 싶은 내용을 적어두세요.">${esc(s.notes)}</textarea><div class="actions"><button class="btn" id="saveNotes">메모 저장</button><span class="small muted">${user?'계정에 저장':'이 브라우저에 저장'}</span></div>`;
 $('detailSave').onclick=()=>{const saved=!stateFor(item).saved;if(changeState(item,{saved})){const button=$('detailSave');button.textContent=saved?'★ 저장됨':'☆ 라이브러리에 저장';button.classList.toggle('accent',saved);button.setAttribute('aria-pressed',String(saved));toast(saved?'내 라이브러리에 저장했습니다.':'저장을 해제했습니다.');}};
 $('saveNotes').onclick=()=>{if(changeState(item,{notes:$('itemNotes').value}))toast('메모를 저장했습니다.');};
 if(isVideo){$('detailComplete').onclick=()=>{const completed=!stateFor(item).completed;if(changeState(item,{completed})){$('detailComplete').textContent=completed?'✓ 시청 완료':'시청 완료로 표시';$('detailComplete').setAttribute('aria-pressed',String(completed));}};{const iframe=document.createElement('iframe');iframe.src=`https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.id)}?autoplay=1&playsinline=1&hl=ko&cc_lang_pref=ko&cc_load_policy=1&rel=0`;iframe.title=videoTitle(item);iframe.allow='accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';iframe.referrerPolicy='strict-origin-when-cross-origin';iframe.allowFullscreen=true;$('player').replaceChildren(iframe);}}
 else {$('channelVideos').onclick=()=>showChannelVideos(item);$('channelShorts').onclick=()=>{closeDialog('detailDialog');mode='shorts';view='shorts';resetFilters();$('channelFilter').value=item.handle;render();$('browseTitle').scrollIntoView({block:'start',behavior:'smooth'});};}
 openDialog('detailDialog');
}
document.addEventListener('click',event=>{
 const b=event.target.closest('button');if(!b)return;
 if(b.dataset.inlineAdmin){admin.manageItem(byKey.get(b.dataset.item),b.dataset.inlineAdmin);return;}
 if(b.dataset.topic!==undefined){topic=b.dataset.topic;page=1;render();}
 if(b.dataset.mode){mode=b.dataset.mode;if(view!=='saved')view=mode;page=1;render();}
 if(b.dataset.save){const item=byKey.get(b.dataset.save);const saved=!stateFor(item).saved;if(changeState(item,{saved}))toast(saved?'내 라이브러리에 저장했습니다.':'저장을 해제했습니다.');}
 if(b.dataset.detail)showDetail(byKey.get(b.dataset.detail));
 if(b.dataset.page){page=Number(b.dataset.page);render();$('results').focus({preventScroll:true});$('resultCount').scrollIntoView({block:'start',behavior:'smooth'});}
 if(b.hasAttribute('data-hashtag')){if($('detailDialog').open)closeDialog('detailDialog');$('query').value='#'+b.dataset.hashtag;page=1;if(!['videos','shorts'].includes(view)){view='videos';mode='videos';location.hash='videos';}render();}
 if(b.hasAttribute('data-empty-reset')){if(view==='saved'){view='channels';mode='channels';}resetFilters();}
});
$('searchForm').onsubmit=e=>{e.preventDefault();page=1;render();};
let inputTimer;$('query').oninput=()=>{clearTimeout(inputTimer);inputTimer=setTimeout(()=>{page=1;render();},180);};
for(const id of ['language','kind','channelFilter','saveFilter','sort'])$(id).onchange=()=>{page=1;render();};
$('resetFilters').onclick=resetFilters;
window.addEventListener('hashchange',parseRoute);
document.addEventListener('keydown',e=>{if(!['admin','requests','help'].includes(view)&&e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!document.querySelector('dialog[open]')){e.preventDefault();$('query').focus();}});
for(const id of ['accountButton','bottomAccount'])$(id).onclick=()=>openDialog('accountDialog');
$('aboutButton').onclick=()=>openDialog('aboutDialog');
async function loadUser(next){
 const currentGeneration=++generation;dirty.clear();user=hasVerifiedEmail(next)?next:null;personal={};if(authReady)closeDialog('detailDialog');
 admin.reset();admin.identify();requests.reset();
 $('signedOut').hidden=!!user;$('signedIn').hidden=!user;$('accountButton').textContent=user?'◉ 내 계정':'◉ 로그인';
 $('currentUser').textContent=user?.email||'';
 if(!user){cloudLoading=false;personal=readGuest();writeStatus();render();return;}
 cloudLoading=true;writeStatus();render();
 try{
  const rows=[];for(let offset=0;;offset+=1000){const {data,error}=await cloud.from('ms_library_state').select('item_key,saved,completed,notes').eq('user_id',user.id).order('item_key').range(offset,offset+999);if(error)throw error;rows.push(...data);if(data.length<1000)break;}
  if(generation!==currentGeneration)return;
  personal=Object.fromEntries(rows.map(r=>[r.item_key,{saved:r.saved,completed:r.completed,notes:r.notes}]));cloudLoading=false;writeStatus();render();
  if(pendingFavorite&&hasVerifiedEmail(user)){const item=byKey.get(pendingFavorite.key);pendingFavorite=null;if(item&&changeState(item,{saved:true})){closeDialog('accountDialog');toast('내 라이브러리에 저장했습니다.');}}

 }catch{if(generation===currentGeneration){$('syncStatus').textContent='계정 기록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.';toast('계정 기록을 불러오지 못했습니다. 저장은 잠시 중지됩니다.');}}
}
$('retrySync').onclick=async()=>{for(const [key,value]of dirty)queueWrite(key,value);await writeQueue;};
$('importGuest').onclick=()=>{if(!hasVerifiedEmail(user)||cloudLoading)return;const guest=readGuest({includeSaved:true});let count=0;for(const [key,value]of Object.entries(guest)){const old=personal[key]||{};const merged={saved:!!(old.saved||value.saved),completed:!!(old.completed||value.completed),notes:old.notes||value.notes||''};personal[key]=merged;queueWrite(key,merged);count++;}render();toast(`${count}개 항목을 계정으로 가져왔습니다.`);};
$('signOut').onclick=async()=>{await writeQueue;if(dirty.size){toast('동기화되지 않은 기록이 있습니다. 저장 다시 시도 후 로그아웃해 주세요.');return;}const {error}=await cloud.auth.signOut();if(error){toast('로그아웃하지 못했습니다. 다시 시도해 주세요.');return;}await loadUser(null);toast('로그아웃했습니다.');};
async function busyForm(form,fn){const b=form.querySelector('button');b.disabled=true;try{await fn();}catch(e){$('authMessage').textContent=e.message||'요청을 처리하지 못했습니다.';}finally{b.disabled=false;}}
$('emailForm').onsubmit=e=>{e.preventDefault();busyForm(e.currentTarget,async()=>{if(!cloud)throw new Error('계정 연결을 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.');emailForCode=$('email').value.trim();const {error}=await cloud.auth.signInWithOtp({email:emailForCode});if(error)throw new Error(error.status===429?'인증 요청이 많습니다. 잠시 후 다시 시도해 주세요.':'인증 메일을 보내지 못했습니다. 이메일 주소와 연결 상태를 확인해 주세요.');$('otpForm').hidden=false;$('authMessage').textContent='인증 메일을 보냈습니다. 받은 코드를 입력하세요.';$('otp').focus();});};
$('otpForm').onsubmit=e=>{e.preventDefault();busyForm(e.currentTarget,async()=>{const {data,error}=await cloud.auth.verifyOtp({email:emailForCode,token:$('otp').value.trim(),type:'email'});if(error)throw new Error('인증 코드가 올바르지 않거나 만료되었습니다.');$('otp').value='';$('authMessage').textContent='로그인했습니다.';if(user?.id!==data.user.id)await loadUser(data.user);});};
async function initCloud(configPromise){
 try{const config=await configPromise;if(!config.url||!config.key)return;
  if(!window.supabase){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/supabase.js';s.onload=resolve;s.onerror=reject;document.head.append(s);});}
  cloud=window.supabase.createClient(config.url,config.key,{auth:{storageKey:'copilot-channel-library-auth-v1',detectSessionInUrl:false}});
  $('cloudStatus').textContent='로그인 기록: Supabase · 개인 기록은 계정별로 접근이 제한됩니다.';
  cloud.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session?.user?.id!==user?.id)setTimeout(()=>loadUser(session.user),0);if(event==='SIGNED_OUT'&&user)setTimeout(()=>loadUser(null),0);});
  const {data,error}=await cloud.auth.getUser();await loadUser(!error?data.user:null);
 }catch(e){$('cloudStatus').textContent='계정 연결 실패 · 잠시 후 새로고침해 주세요.';throw e;}
}
function acceptCatalog(next){
 const wasReady=catalogReady;
 catalog=next;catalogReady=true;catalogError='';byKey.clear();for(const item of [...catalog.channels,...catalog.videos])byKey.set(item.key,item);
  $('channelStat').textContent=number(catalog.channels.length);$('videoStat').textContent=number(catalog.partial?catalog.meta.longform_count:catalog.videos.filter(v=>v.format!=='short').length);$('shortsStat').textContent=number(catalog.partial?catalog.meta.shorts_count:catalog.videos.filter(v=>v.format==='short').length);$('dataDate').textContent=catalog.meta.last_synced_at?'최근 수집 · '+new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'}).format(new Date(catalog.meta.last_synced_at)):'매일 03:00 · 한국 시간';
  $('aboutData').textContent=`현재 공개 채널 ${number(catalog.channels.length)}개 · 공개 영상 ${number(catalog.meta.video_count??catalog.videos.length)}개. 관리자가 삭제한 채널과 숨긴 영상은 목록에서 제외됩니다. 최초 구독 데이터 기준 ${catalog.meta.captured_at||'2026-12-12'}.`;
  const selected=$('channelFilter').value;$('channelFilter').replaceChildren();const all=document.createElement('option');all.value='';all.textContent='전체 채널';$('channelFilter').append(all);for(const c of [...catalog.channels].sort((a,b)=>a.name.localeCompare(b.name,'ko'))){const o=document.createElement('option');o.value=c.handle;o.textContent=c.name;$('channelFilter').append(o);}$('channelFilter').value=selected;if(!$('channelFilter').value)$('channelFilter').value='';

 if(wasReady)render();else parseRoute();
}
function catalogFailure(error){catalogReady=false;catalogError=error.message||'카탈로그 연결 실패';catalog={channels:[],videos:[],meta:catalog.meta};byKey.clear();closeDialog('detailDialog');render();}
async function refreshCatalog(snapshot){
 const revision=++catalogRevision;
 try{const next=await loadLiveCatalog(publicCloud||cloud,catalog.meta,{initial:true,snapshot,baseURL:catalogBase});if(revision!==catalogRevision)return;acceptCatalog(next);}
 catch(e){if(revision===catalogRevision)catalogFailure(e);throw e;}
}
function ensureFullCatalog(){
 if(!catalog.partial||fullCatalogLoad)return;const revision=catalogRevision;
 fullCatalogLoad=loadLiveCatalog(publicCloud||cloud,catalog.meta,{baseURL:catalogBase}).then(next=>{if(revision===catalogRevision)acceptCatalog(next);}).catch(error=>{if(revision===catalogRevision)catalogFailure(error);}).finally(()=>{fullCatalogLoad=null;if(revision!==catalogRevision&&catalogReady&&catalog.partial&&(mode!=='channels'||view==='saved'||Object.entries(personal).some(([key,s])=>key.startsWith('video:')&&s.saved)))ensureFullCatalog();});
}
function finishAuthentication(){
 authReady=true;$('accountButton').disabled=false;$('accountButton').textContent=user?'◉ 내 계정':'◉ 로그인';
 if(activeItem&&$('detailDialog').open){const s=stateFor(activeItem),b=$('detailSave');if(b){b.disabled=false;b.textContent=s.saved?'★ 저장됨':'☆ 라이브러리에 저장';b.classList.toggle('accent',s.saved);b.setAttribute('aria-pressed',String(s.saved));}if($('detailComplete')){$('detailComplete').textContent=s.completed?'✓ 시청 완료':'시청 완료로 표시';$('detailComplete').setAttribute('aria-pressed',String(s.completed));}if($('itemNotes')&&!$('itemNotes').value)$('itemNotes').value=s.notes||'';}
 render();
}
async function init(){
 $('accountButton').disabled=true;$('accountButton').textContent='◉ 계정 확인 중';parseRoute();
 const configPromise=fetch('./config.json').then(r=>{if(!r.ok)throw Error('연결 설정을 확인해 주세요.');return r.json();});
 const snapshotPromise=fetch(new URL('catalog-cache.json',catalogBase),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('목록 캐시를 불러오지 못했습니다.');return r.json();}).catch(bootstrapError=>({bootstrapError}));
 initCloud(configPromise).catch(()=>{$('authMessage').textContent='계정 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';}).finally(finishAuthentication);
 try{const config=await configPromise;if(!config.url||!config.key)throw Error('연결 설정을 확인해 주세요.');publicCloud={rpc:async(name,args={})=>{try{const response=await fetch(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(args)});const data=await response.json();return response.ok?{data}:{error:new Error(data.message||'공개 목록에 연결할 수 없습니다.')};}catch(error){return {error};}}};await refreshCatalog(await snapshotPromise);}
 catch(error){catalogFailure(error);}
}
init();
