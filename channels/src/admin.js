import {TOPICS} from './catalog.js';
const $=id=>document.getElementById(id);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>value?new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeZone:'Asia/Seoul'}).format(new Date(value)):'—';
const size=50;
export function createAdmin({getClient,getUser,toast,openAccount,onCatalogChanged}) {
 let allowed=false,checking=false,tab='channels',offset=0,total=0,revision=0,identityRevision=0,busy=false,rows=[],lastLoaded='',pendingAction=null;
 const panel=$('adminPanel');
 panel.innerHTML=`<div class="admin-heading"><div><p class="eyebrow">LIBRARY MANAGEMENT</p><h1 id="adminTitle">라이브러리 관리자</h1><p class="muted">채널, 영상 공개 상태와 관리자 권한을 관리합니다.</p></div><button class="btn" id="adminRefresh">새로고침 ↻</button></div><div id="adminGate" class="empty"></div><div id="adminWorkspace" hidden><div class="admin-tabs" role="tablist" aria-label="관리 메뉴"><button role="tab" data-admin-tab="channels" aria-selected="true">채널 관리</button><button role="tab" data-admin-tab="videos" aria-selected="false">영상 관리</button><button role="tab" data-admin-tab="members" aria-selected="false">회원·관리자</button></div><div class="admin-toolbar"><form id="adminSearchForm"><label class="sr-only" for="adminQuery">관리 목록 검색</label><input type="search" id="adminQuery" maxlength="200" placeholder="채널 이름 또는 핸들 검색"><button class="btn" type="submit">검색</button></form><label id="adminStatusLabel">상태 <select id="adminStatus"><option value="active">등록된 채널</option><option value="deleted">삭제된 채널</option><option value="all">전체 채널</option></select></label><button class="btn accent" id="adminAddChannel">＋ 채널 추가</button></div><p id="adminHelp" class="small muted"></p><p id="adminMessage" role="status" aria-live="polite"></p><div class="admin-table-scroll" tabindex="0" role="region" aria-label="관리 목록"><table class="admin-table"><thead id="adminTableHead"></thead><tbody id="adminRows"></tbody></table></div><div class="admin-pager" id="adminPager"></div></div>`;
 const add=document.createElement('dialog');add.id='addChannelDialog';add.setAttribute('aria-labelledby','addChannelTitle');
 add.innerHTML=`<div class="dialog-head"><h2 id="addChannelTitle">채널 추가</h2><button class="icon-button" id="closeAddChannel" aria-label="채널 추가 닫기">✕</button></div><form id="addChannelForm"><label for="newChannelHandle">YouTube 채널 주소 또는 @핸들</label><input id="newChannelHandle" required maxlength="240" placeholder="https://www.youtube.com/@channel"><label for="newChannelName">채널 이름</label><input id="newChannelName" required maxlength="150" placeholder="채널 표시 이름"><div class="admin-form-pair"><label>언어<select id="newChannelLanguage"><option value="ko">한국어</option><option value="en">영어 / 기타</option></select></label><label>유형<select id="newChannelKind"><option value="community">커뮤니티</option><option value="official">공식 채널</option></select></label></div><fieldset class="admin-topic-checks"><legend>주제 (1개 이상)</legend>${TOPICS.map(t=>`<label><input type="checkbox" name="channelTopic" value="${escape(t)}">${escape(t)}</label>`).join('')}</fieldset><label for="newChannelDescription">채널 설명 (선택)</label><textarea id="newChannelDescription" maxlength="2000"></textarea><p class="small muted">등록 즉시 채널 파인더에 표시됩니다. 영상은 수집된 데이터가 있을 때 목록에 표시됩니다.</p><p id="addChannelMessage" role="status"></p><button class="btn accent" type="submit">채널 등록</button></form>`;document.body.append(add);
 const confirm=document.createElement('dialog');confirm.id='adminConfirmDialog';confirm.setAttribute('aria-labelledby','adminConfirmTitle');
 confirm.innerHTML='<h2 id="adminConfirmTitle"></h2><p id="adminConfirmText"></p><p id="adminConfirmError" role="status"></p><div class="actions"><button class="btn" id="adminCancel">취소</button><button class="btn accent" id="adminConfirm">확인</button></div>';document.body.append(confirm);
 function statusMessage(message){$('adminMessage').textContent=message;}
 function gate(){
  const signedIn=!!getUser();$('adminWorkspace').hidden=!allowed;$('adminGate').hidden=allowed;$('adminRefresh').hidden=!allowed;
  if(!allowed)$('adminGate').innerHTML=checking?'<p>관리자 권한을 확인하고 있습니다.</p>':signedIn?'<h3>관리자 권한이 필요합니다.</h3><p>관리자로 지정된 계정으로 로그인해 주세요.</p>':'<h3>관리자 로그인이 필요합니다.</h3><p>관리자 이메일로 인증한 후 이용할 수 있습니다.</p><button class="btn accent" id="adminLogin">로그인</button>';
  $('adminLogin')?.addEventListener('click',openAccount);
 }
 async function identify(){
  const epoch=++identityRevision;allowed=false;checking=!!getUser();$('adminLink').hidden=true;rows=[];lastLoaded='';++revision;$('adminRows').replaceChildren();statusMessage('');gate();
  if(!getUser())return;
  try{const {data,error}=await getClient().rpc('ms_library_admin_status');if(epoch!==identityRevision)return;if(error)throw error;allowed=!!data?.is_admin;$('adminLink').hidden=!allowed;}
  catch{if(epoch===identityRevision)toast('관리자 권한을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
  if(epoch!==identityRevision)return;checking=false;gate();if(allowed&&!panel.hidden)await load();
 }
 function render(){gate();if(allowed&&!panel.hidden&&lastLoaded!==`${getUser()?.id}:${tab}`)load();}
 function setTab(next){tab=next;offset=0;rows=[];$('adminQuery').value='';for(const b of panel.querySelectorAll('[data-admin-tab]'))b.setAttribute('aria-selected',String(b.dataset.adminTab===tab));
  $('adminStatusLabel').hidden=tab==='members';$('adminAddChannel').hidden=tab!=='channels';
  $('adminQuery').placeholder=tab==='channels'?'채널 이름 또는 핸들 검색':tab==='videos'?'영상 제목 또는 채널 이름 검색':'가입 이메일 검색';
  $('adminStatus').innerHTML=tab==='videos'?'<option value="all">전체 영상</option><option value="visible">공개 영상</option><option value="hidden">숨김 영상</option>':'<option value="active">등록된 채널</option><option value="deleted">삭제된 채널</option><option value="all">전체 채널</option>';
  load();
 }
 async function rpc(name,args){const {data,error}=await getClient().rpc(name,args);if(error)throw error;return data;}
 async function load(){
  if(!allowed)return;const epoch=++revision;lastLoaded=`${getUser()?.id}:${tab}`;const target=tab;statusMessage('목록을 불러오는 중입니다.');$('adminRows').replaceChildren();$('adminPager').replaceChildren();
  $('adminTableHead').innerHTML=target==='channels'?'<tr><th scope="col">채널</th><th scope="col">주제</th><th scope="col">영상 수</th><th scope="col">상태</th><th scope="col">관리</th></tr>':target==='videos'?'<tr><th scope="col">영상</th><th scope="col">채널</th><th scope="col">공개 상태</th><th scope="col">관리</th></tr>':'<tr><th scope="col">가입 이메일</th><th scope="col">가입일</th><th scope="col">인증</th><th scope="col">권한</th><th scope="col">관리</th></tr>';
  $('adminHelp').textContent=target==='channels'?'채널을 삭제하면 해당 채널과 영상이 일반 목록에서 제외됩니다. 삭제된 채널에서 복구할 수 있습니다.':target==='videos'?'숨긴 영상은 검색과 내 라이브러리에서 제외됩니다. 삭제된 채널의 영상은 채널을 복구해야 다시 표시됩니다.':'기존 Ignite 허브와 동일한 가입 계정 목록입니다. 이메일 인증을 완료한 사용자에게 관리자 권한을 부여할 수 있습니다.';
  try{const args={p_query:$('adminQuery').value.trim(),p_offset:offset};if(target!=='members')args.p_status=$('adminStatus').value;if(target==='videos')args.p_channel='';const result=await rpc(`ms_library_admin_${target}`,args);if(epoch!==revision)return;rows=result.items||[];total=Number(result.total)||0;statusMessage(`총 ${total.toLocaleString('ko-KR')}개${total?` · ${offset+1}–${Math.min(offset+size,total)}`:''}`);drawRows();
  }catch(e){if(epoch!==revision)return;statusMessage(e.code==='42501'?'관리자 권한이 없거나 해제되었습니다.':e.message||'목록을 불러오지 못했습니다. 새로고침해 주세요.');if(e.code==='42501'){allowed=false;$('adminLink').hidden=true;gate();}}
 }
 function drawRows(){
  $('adminRows').innerHTML=rows.map((r,i)=>tab==='channels'?`<tr><td><strong>${escape(r.data.name)}</strong><small>${escape(r.data.handle)}</small></td><td>${escape((r.data.topics||[]).join(' · '))}</td><td>${Number(r.video_count).toLocaleString('ko-KR')}</td><td><span class="admin-badge ${r.deleted_at?'off':'on'}">${r.deleted_at?'삭제됨':'등록됨'}</span></td><td><button class="btn ${r.deleted_at?'':'danger'}" data-admin-action="channel" data-row="${i}">${r.deleted_at?'복구':'삭제'}</button></td></tr>`:tab==='videos'?`<tr><td><a href="https://www.youtube.com/watch?v=${escape(r.id)}" target="_blank" rel="noopener">${escape(r.data.title)} ↗</a><small>${escape(r.id)}</small></td><td>${escape(r.data.channel_name)}</td><td><span class="admin-badge ${r.is_visible&&!r.channel_deleted_at?'on':'off'}">${r.channel_deleted_at?'채널 삭제됨':r.is_visible?'공개':'숨김'}</span></td><td><button class="btn" data-admin-action="video" data-row="${i}" ${r.channel_deleted_at?'disabled title="채널을 먼저 복구해 주세요."':''}>${r.is_visible?'숨기기':'보이기'}</button></td></tr>`:`<tr><td><strong>${escape(r.email)}</strong><small>${getUser()?.id===r.id?'현재 로그인 계정':''}</small></td><td>${date(r.created_at)}</td><td>${r.email_confirmed_at?'인증 완료':'미인증'}</td><td><span class="admin-badge ${r.is_admin?'on':''}">${r.is_primary?'기본 관리자':r.is_admin?'관리자':'일반 회원'}</span></td><td>${r.is_primary?'<span class="small muted">해제 불가</span>':`<button class="btn ${r.is_admin?'':'accent'}" data-admin-action="role" data-row="${i}" ${r.email_confirmed_at?'':'disabled title="이메일 인증 후 지정할 수 있습니다."'}>${r.is_admin?'관리자 해제':'관리자 지정'}</button>`}</td></tr>`).join('');
  if(!rows.length)$('adminRows').innerHTML=`<tr><td colspan="5" class="admin-empty">검색 결과가 없습니다.</td></tr>`;
  $('adminPager').innerHTML=total>size?`<button class="btn" data-admin-page="${offset-size}" ${offset===0?'disabled':''}>← 이전</button><span>${Math.floor(offset/size)+1} / ${Math.ceil(total/size)}</span><button class="btn" data-admin-page="${offset+size}" ${offset+size>=total?'disabled':''}>다음 →</button>`:'';
 }
 function requestAction(title,message,action){pendingAction={action,userId:getUser()?.id};$('adminConfirmTitle').textContent=title;$('adminConfirmText').textContent=message;$('adminConfirmError').textContent='';confirm.showModal();}
 async function mutate(action,{catalogChange=true}={}){
  if(busy)return;busy=true;const currentIdentity=identityRevision;const disable=()=>{for(const b of document.querySelectorAll('#adminWorkspace button,#adminConfirmDialog button,#addChannelDialog button'))b.disabled=true;};disable();
  let committed=false;
  try{await action();committed=true;if(currentIdentity!==identityRevision)return;confirm.close();add.close();toast('변경 사항을 저장했습니다.');lastLoaded='';if(catalogChange)await onCatalogChanged();else await identify();if(allowed)await load();}
  catch(e){if(currentIdentity!==identityRevision)return;const message=committed?'변경 사항은 저장됐지만 목록을 다시 불러오지 못했습니다. 새로고침해 주세요.':e.code==='42501'?'관리자 권한이 없거나 해제되었습니다.':e.message||'저장하지 못했습니다. 다시 시도해 주세요.';statusMessage(message);$('addChannelMessage').textContent=message;$('adminConfirmError').textContent=message;toast(message);}
  finally{busy=false;for(const b of document.querySelectorAll('#adminWorkspace button,#adminConfirmDialog button,#addChannelDialog button'))b.disabled=false;drawRows();}
 }
 panel.addEventListener('click',event=>{const b=event.target.closest('button');if(!b||busy)return;
  if(b.dataset.adminTab)setTab(b.dataset.adminTab);
  if(b.dataset.adminPage!==undefined){offset=Math.max(0,Number(b.dataset.adminPage));load();}
  if(b.dataset.adminAction){const r=rows[Number(b.dataset.row)];if(!r)return;
   if(b.dataset.adminAction==='channel')requestAction(r.deleted_at?'채널 복구':'채널 삭제',`${r.data.name} 채널을 ${r.deleted_at?'복구합니다. 기존 영상의 공개 설정도 유지됩니다.':'목록에서 삭제합니다. 해당 채널의 영상도 표시되지 않습니다. 삭제된 채널에서 복구할 수 있습니다.'}`,()=>rpc('ms_library_set_channel_deleted',{p_id:r.id,p_deleted:!r.deleted_at}));
   if(b.dataset.adminAction==='video')requestAction(r.is_visible?'영상 숨기기':'영상 보이기',`“${r.data.title}” 영상을 ${r.is_visible?'라이브러리에서 숨깁니다.':'라이브러리에 다시 표시합니다.'}`,()=>rpc('ms_library_set_video_visible',{p_id:r.id,p_visible:!r.is_visible}));
   if(b.dataset.adminAction==='role')requestAction(r.is_admin?'관리자 권한 해제':'관리자 지정',`${r.email} 계정의 관리자 권한을 ${r.is_admin?'해제합니다.':'부여합니다. 이 사용자는 채널·영상·회원 권한을 관리할 수 있습니다.'}`,()=>rpc('ms_library_set_admin',{p_user_id:r.id,p_admin:!r.is_admin}));
  }
 });
 $('adminConfirm').onclick=()=>{const pending=pendingAction;if(!pending||pending.userId!==getUser()?.id)return;mutate(pending.action,{catalogChange:tab!=='members'});};
 $('adminCancel').onclick=()=>confirm.close();confirm.addEventListener('cancel',e=>{if(busy)e.preventDefault();});confirm.addEventListener('close',()=>pendingAction=null);
 $('adminSearchForm').onsubmit=e=>{e.preventDefault();offset=0;load();};$('adminStatus').onchange=()=>{offset=0;load();};$('adminRefresh').onclick=()=>identify();
 $('adminAddChannel').onclick=()=>{$('addChannelMessage').textContent='';add.showModal();};$('closeAddChannel').onclick=()=>add.close();add.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('addChannelForm').onsubmit=e=>{e.preventDefault();let handle=$('newChannelHandle').value.trim();try{if(/^https?:/i.test(handle)){const u=new URL(handle);if(!['youtube.com','www.youtube.com'].includes(u.hostname))throw new Error();handle=decodeURIComponent(u.pathname.split('/')[1]);}if(!/^@[\p{L}\p{N}_.-]{1,100}$/u.test(handle))throw new Error();}catch{$('addChannelMessage').textContent='YouTube의 @핸들 주소를 입력해 주세요.';return;}const topics=[...add.querySelectorAll('[name="channelTopic"]:checked')].map(x=>x.value);if(!topics.length){$('addChannelMessage').textContent='주제를 한 개 이상 선택해 주세요.';return;}mutate(()=>rpc('ms_library_add_channel',{p_handle:handle,p_name:$('newChannelName').value.trim(),p_topics:topics,p_language:$('newChannelLanguage').value,p_kind:$('newChannelKind').value,p_description:$('newChannelDescription').value.trim()}).then(()=>{$('addChannelForm').reset();}));};
 return {identify,render,isAdmin:()=>allowed,reset(){++identityRevision;++revision;allowed=false;checking=false;rows=[];lastLoaded='';pendingAction=null;confirm.close();add.close();$('adminRows').replaceChildren();$('adminLink').hidden=true;gate();}};
}
