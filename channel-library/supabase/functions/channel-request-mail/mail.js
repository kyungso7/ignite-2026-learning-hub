export function composeMail(item) {
 const p=item.payload;
 const action={add:'추가',delete:'삭제',hide:'숨김'}[p.action];
 if(!action||!['received','result'].includes(item.kind))throw new Error('Invalid mail payload');
 const base='https://kyungso7.github.io/ignite-2026-learning-hub/channels/';
 const common=['채널: '+p.channel_name,'주소: https://www.youtube.com/'+p.handle,'신청 종류: '+action,'접수 번호: '+p.id];
 const received=item.kind==='received';
 if(!received&&!['approved','rejected'].includes(p.status))throw new Error('Invalid decision');
 return {
  from:'코파일럿 클럽 채널 라이브러리 <noreply@auth.futureworkers.club>',
  to:[item.recipient],
  subject:received?'[채널 라이브러리] 채널 '+action+' 신청이 접수되었습니다':'[채널 라이브러리] 채널 '+action+' 신청 '+(p.status==='approved'?'승인':'반려')+' 안내',
  text:[received?'새로운 채널 신청이 접수되었습니다.':'신청하신 채널의 검토가 완료되었습니다.','',...common,'',
   ...(received?['신청자: '+p.applicant_email,'신청 사유:',p.reason,'','관리자 화면에서 신청 내용을 검토해 주세요.',base+'#admin?tab=requests']:
    ['처리 결과: '+(p.status==='approved'?'승인':'반려'),p.status==='rejected'?'반려 사유:':'관리자 안내:',p.review_note||'신청 내용이 반영되었습니다.','','로그인 후 채널 신청 페이지에서 내역을 확인할 수 있습니다.',base+'#requests']),
   '','동일 채널 주소의 재신청은 신청일로부터 1개월이 지난 후 가능합니다. 검토 중에는 재신청할 수 없습니다.'
  ].join('\n'),
 };
}

export async function deliverBatch(messages,{send,finish,pause=()=>new Promise(resolve=>setTimeout(resolve,600))}) {
 let failed=0;
 for(const [index,item] of messages.entries()){
  if(index)await pause();
  let error=null,providerId=null;
  try{providerId=await send(composeMail(item),'channel-request/'+item.id);if(!providerId)throw new Error();}
  catch(e){error=/^Resend HTTP [0-9]{3}$/.test(e?.message)?e.message:'Delivery attempt failed';}
  try{if(!await finish(item.id,error,providerId))failed++;else if(error)failed++;}catch{failed++;}
 }
 return {processed:messages.length,failed};
}
