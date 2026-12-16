function initReminderPanel(calendar){
  const status=document.getElementById('reminder-status'),list=document.getElementById('reminder-list');
  let storage=null,currentUser=null,version=0;
  const displayed = new Map();
  // 상단 팝업과 스타일은 이 모듈에서 준비하므로 HTML 수정은 필요 없습니다.
  const style=document.createElement('style');
  style.textContent=`
    .reminder-toasts{position:fixed;top:20px;right:20px;z-index:10000;width:min(380px,calc(100vw - 32px));display:flex;flex-direction:column;gap:12px;max-height:calc(100dvh - 40px);overflow:auto;pointer-events:none}
    .reminder-toast{pointer-events:auto;background:#fff;color:#252738;border:1px solid #ded8f5;border-left:5px solid #6b4ee6;border-radius:14px;padding:16px;box-shadow:0 8px 30px #25273826;animation:reminder-enter .2s ease-out;overflow-wrap:anywhere}
    .reminder-toast-header{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .reminder-toast strong{color:#5b3dcc;font-size:14px}
    .reminder-toast p{margin:10px 0 4px;line-height:1.5;font-size:15px;font-weight:600}
    .reminder-toast small{display:block;line-height:1.6;color:#60677c}
    .reminder-toast button{border:0;background:transparent;cursor:pointer;font:inherit;color:#60677c;padding:4px 8px;border-radius:6px}
    .reminder-toast button:focus-visible{outline:2px solid #6b4ee6}
    @keyframes reminder-enter{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:translateY(0)}}
    @media(prefers-reduced-motion:reduce){.reminder-toast{animation:none}}
    @media(max-width:600px){.reminder-toasts{top:12px;right:16px}}
  `;
  document.head.append(style);
  const toastHost=document.createElement('div');
  toastHost.className='reminder-toasts';
  toastHost.setAttribute('aria-label','새 일정 알림');
  // 아래 목록이 이미 live 영역이므로 중복 낭독은 피합니다.
  document.body.append(toastHost);
  const toastTimers=new Map();
  function clearToasts(){for(const close of [...toastTimers.values()])close();}
  function scheduleColor(eventId){
    const event=calendar.getEvents().find(e=>String(e.id)===String(eventId));
    const color=event?.backgroundColor || event?.color || event?.borderColor;
    return typeof color==='string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#6b4ee6';
  }
  function readableColor(color){
    // 흰 배경에서 밝은 일정 색상도 읽을 수 있도록 글자색만 어둡게 조정합니다.
    let rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    const luminance=values=>values.map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
    while(1.05/(luminance(rgb)+0.05)<4.5)rgb=rgb.map(v=>Math.floor(v*0.85));
    return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  function showToast(event){
    const toast=document.createElement('section'),header=document.createElement('div');
    const label=document.createElement('strong'),title=document.createElement('p');
    const detail=document.createElement('small'),closeButton=document.createElement('button');
    toast.className='reminder-toast';header.className='reminder-toast-header';
    function recolor(){
      const color=scheduleColor(event.id);
      toast.style.borderLeftColor=color;
      toast.style.borderTopColor=color+'55';
      toast.style.borderRightColor=color+'55';
      toast.style.borderBottomColor=color+'55';
      label.style.color=readableColor(color);
      title.style.color=readableColor(color);
    }
    recolor();
    label.textContent=event.stage==='ten'?'일정 시작 10분 이내':'일정 시작 1시간 이내';
    title.textContent=event.title;
    detail.textContent='시작: '+new Date(event.start).toLocaleString('ko-KR');
    closeButton.type='button';closeButton.textContent='닫기';
    closeButton.setAttribute('aria-label',event.title+' 팝업 닫기');
    let timer=null;
    function close(){clearTimeout(timer);toast.remove();toastTimers.delete(toast);}
    function pause(){clearTimeout(timer);}
    function resume(){clearTimeout(timer);timer=setTimeout(close,300000);}
    closeButton.onclick=close;
    toast.addEventListener('mouseenter',pause);toast.addEventListener('mouseleave',resume);
    toast.addEventListener('focusin',pause);toast.addEventListener('focusout',resume);
    header.append(label,closeButton);toast.append(header,title,detail);
    toastHost.prepend(toast);toastTimers.set(toast,close);resume();
    // 다수 일정이 한꺼번에 도착해도 화면을 모두 가리지 않습니다.
    if(toastHost.children.length>3){const oldest=toastHost.children[toastHost.children.length-1];toastTimers.get(oldest)?.();}
    close.recolor=recolor;
    return close;
  }
  try{storage=window.localStorage;}catch(_){}
  const reminders=CampusReminders.createReminder({getEvents:()=>calendar.getEvents(),storage,onNotify(event){
    const li=document.createElement('li'),text=document.createElement('p'),button=document.createElement('button');
    text.textContent=event.title+' · '+event.message+' 시작: '+new Date(event.start).toLocaleString('ko-KR');
    button.type='button';button.textContent='닫기';
    const closeToast=showToast(event);
    button.onclick=()=>{li.remove();closeToast();};
    li.append(text,button);list.prepend(li);
    displayed.set(li, {id:event.id, start:event.start, stage:event.stage, userId:event.userId, closeToast});
  }});
  function setUser(user){
    const id=user?.user_id==null?null:String(user.user_id);
    if(id!==currentUser){list.replaceChildren();displayed.clear();clearToasts();currentUser=id;reminders.setUser(id);}
    status.textContent=id===null?'로그인 후 일정 알림을 확인할 수 있습니다.':'로그인한 사용자의 일정을 확인하고 있습니다.';
    reminders.check();
  }
  async function refreshSession(){
    const request=++version;
    try{
      const response=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
      if(request!==version)return;
      if(response.status===401){setUser(null);return;}
      if(!response.ok)throw Error('session');
      const data=await response.json();if(request!==version)return;
      if(!data.success||data.user?.user_id==null)throw Error('session');
      setUser(data.user);
    }catch(_){if(request!==version)return;setUser(null);status.textContent='로그인 서버에 연결하지 못했습니다. 팀 서버를 실행해주세요.';}
  }
  function authChanged(){++version;setUser(null);refreshSession();}
  function visible(){if(!document.hidden)refreshSession();}
  function updated(){
    const events=calendar.getEvents();
    for(const [li,record] of displayed){
      const event=events.find(e=>String(e.id)===record.id);
      const owner=event?.user_id??event?.extendedProps?.user_id;
      const remaining=record.start-Date.now();
      if(!li.parentNode || !event || owner==null || String(owner)!==record.userId ||
         new Date(event.start).getTime()!==record.start || event.allDay ||
         event.reminderEnabled===false || event.extendedProps?.reminderEnabled===false ||
         remaining<=0 || (record.stage==='hour' && remaining<=600000)){
        li.remove();record.closeToast();displayed.delete(li);
      } else {
        record.closeToast.recolor();
      }
    }
    reminders.check();
  }
  window.addEventListener('auth-changed',authChanged);
  document.addEventListener('visibilitychange',visible);
  calendar.on('eventsSet',updated);
  const cleanup=setInterval(updated,1000);
  const poll=setInterval(refreshSession,30000);refreshSession();
  return {refreshSession,destroy(){++version;clearInterval(poll);clearInterval(cleanup);reminders.setUser(null);list.replaceChildren();displayed.clear();clearToasts();toastHost.remove();style.remove();window.removeEventListener('auth-changed',authChanged);document.removeEventListener('visibilitychange',visible);calendar.off('eventsSet',updated);}};
}
