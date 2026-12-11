import * as view from './views.mjs';
import {icon} from './icons.mjs';
import {store} from './store.mjs';
import {actors,seed} from './demo.mjs';
import {activeCultureTasks,competitionKind,day,defaultCompetition,pretty,parseDay,reviewLocalTime,studentCompetition,studentWorkspace,workspaceHome} from './model.mjs';
import {drawHelix} from './art.mjs';
import {createActions,coachAnswer,orderRequestText} from './actions.mjs';
import {paperSources,searchPapers} from './papers.mjs';

const {esc,btn,glyphBtn,empty,nav}=view;
const root=document.querySelector('#app'), modal=document.querySelector('#modal'), notice=document.querySelector('#toast');
const validRoutes=[...nav.flatMap(([,items])=>items.map(([key])=>key)),'competition'];
const onLanding=()=>/^\/welcome(?:\/|\/index\.html)?$/.test(location.pathname);
const onSharedLab=()=>/^\/lab(?:\/|\/index\.html)?$/.test(location.pathname);
const sharedSection=()=>location.hash==='#catalog'?'catalog':'protocols';
function routeFromHash(){
  if(onLanding())return 'welcome';
  const route=location.hash.slice(2);
  if(route==='safety')return 'lab-reports';
  return validRoutes.includes(route)?route:'';
}
let data=seed(), version=0, reviewVersion=0, toastTimer, stopLive=()=>{};
const ui={route:routeFromHash(), sharedSection:sharedSection(), reviewDate:reviewLocalTime().slice(0,10), reviewSlots:null, reviewError:'', taskFilter:'Today', selected:day(), calendarMode:'Week', projectFilter:'',eventFilter:'', demoActorKey:localStorage.getItem('benchflow.demo.actor')||'student', role:'student', dark:localStorage.getItem('benchflow.theme')==='dark', reminders:localStorage.getItem('benchflow.reminders')!=='off', actor:actors.student, live:false, ai:false, navOpen:false, sdsQuery:'', safetyTab:'catalog', materialProject:'', materialQuery:'', materialGroup:'', materialStatus:'', catalogQuery:'', catalogProtocol:'', labRunUrl:'', assistantDraft:'', litQuery:'',litYear:'',papers:[],chat:[],litLoading:false,litError:'',loadError:''};

function toast(message) {
  notice.textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{notice.textContent='';},4200);
}
function dialog(title,content) {
  modal.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${glyphBtn('Close dialog','close','close')}</div><div class="dialog-body">${content}</div>`;
  if(!modal.open)modal.showModal();
}
function close(){if(modal.open)modal.close();}
function updateIdentity(){
  ui.live=store.live;ui.ai=store.live&&store.aiEnabled;
  if(!ui.live){
    ui.actor=actors[ui.demoActorKey]||actors.student;
    ui.role=ui.actor.role;
    return;
  }
  ui.role=store.role;
  const name=store.displayName||store.user?.email?.split('@')[0]||'Researcher';
  const label={student:'Student researcher',mentor:'Lab mentor',admin:'Lab administrator'}[store.role];
  ui.actor={name,initials:name.slice(0,2).toUpperCase(),label,id:store.user?.id,email:store.user?.email,role:ui.role};
}
function useDarkTheme(){
  const preference=localStorage.getItem('benchflow.theme');
  return preference ? preference==='dark' : ['student','mentor'].includes(ui.role);
}
function workspaceData(){
  const isStudent=ui.role==='student';
  const records=isStudent?studentWorkspace(data,ui.actor):data;
  const competitionDate=isStudent?(studentCompetition(records.deadlines,ui.actor.id)??defaultCompetition):undefined;
  const deadlines=records.deadlines.filter(item=>item.kind!==competitionKind&&(isStudent||item.kind!=='Competition'));
  return {...records,deadlines,competitionDate};
}
function isReviewer(){return ['admin','mentor'].includes(ui.role);}
ui.litSource='pubmed';
ui.studentRoster=null;
ui.studentError='';
ui.selectedStudent='';
let rosterVersion=0, paperSearch;
function stepReviewMonth(offset){
  const current=parseDay(ui.reviewDate);
  ui.reviewDate=day(0,new Date(current.getFullYear(),current.getMonth()+offset,1));
  render();
}
function navigate(route){
  close();
  if(onLanding()){ location.href='/#/'+route;return; }
  if(route==='mentor' && !isReviewer()){toast('Your membership does not include mentor access.');return;}
  if(route==='students'&&!isReviewer()){toast('Mentor access is required.');return;}
  if(route==='competition'&&ui.role!=='student')return;
  const enteringReviews=route==='review-sessions'&&ui.route!==route;
  const enteringStudents=route==='students'&&ui.route!==route;
  if(enteringStudents){ui.studentRoster=null;ui.selectedStudent='';ui.studentError='';}
  if(enteringReviews){ui.reviewSlots=null;ui.reviewError='';}
  ui.route=route;ui.navOpen=false;
  if(location.hash!=='#/'+route) history.pushState(null,'','#/'+route);
  render(); scrollTo(0,0);
  root.querySelector('#main')?.focus({preventScroll:true});
  if(enteringReviews)void refreshReviews();
  if(enteringStudents)void refreshStudents();
  if(route==='literature')void store.cleanupPaperUploads().catch(()=>{});
}
function render(){
  const focused=document.activeElement?.id==='question'?document.activeElement:null;
  const restoreDraftFocus=()=>{
    const input=document.querySelector('#question');
    if(!focused||!input)return;
    input.focus({preventScroll:true});
    input.setSelectionRange(focused.selectionStart,focused.selectionEnd);
  };
  updateIdentity();
  ui.dark=useDarkTheme();
  document.documentElement.dataset.theme=ui.dark?'dark':'light';
  if(onSharedLab()){root.innerHTML=view.labReference(ui);return;}
  if(ui.route==='welcome'){
    root.innerHTML=view.landing();
    drawHelix(document.querySelector('#helix'));
    return;
  }
  if(!ui.route)ui.route=workspaceHome(ui.role);
  if(['mentor','students'].includes(ui.route)&&!isReviewer())ui.route=workspaceHome(ui.role);
  if(ui.route==='competition'&&ui.role!=='student')ui.route=workspaceHome(ui.role);
  const workspace=workspaceData();
  const d={...workspace,tasks:activeCultureTasks(workspace)};
  const content=ui.loadError?view.card('Workspace unavailable',ui.loadError,empty('Could not load records','Try reloading the page.')):ui.live&&!store.labId?view.card('Membership required','Ask a lab administrator to add this email to a laboratory.',empty('No laboratory memberships','Once added, sign in again to open your shared workspace.'),btn('Sign out','logout')):(ui.route==='lab-reports'?view.labReports(d,ui):ui.route==='order-requests'?view.orderRequests(d,ui):ui.route==='review-sessions'?view.reviewSessions(d,{...ui,reviewNow:reviewLocalTime()}):view[ui.route]?.(d,ui))||view.overview(d,ui);
  if(ui.role==='student'){
    root.innerHTML=view.studentShell(content,ui);
    restoreDraftFocus();
    drawHelix(document.querySelector('#helix'));
    return;
  }
  const activeItem=nav.flatMap(([,items])=>items).find(([key])=>key===ui.route);
  const title=activeItem?.[1]||'Overview';
  const sidebar=nav.map(([label,items])=>{
    const entries=items.map(([key,name,glyph])=>
      `<button class="nav-item" ${key===ui.route?'aria-current="page"':''} data-action="${key}">${icon(glyph,16)}${name}</button>`).join('');
    return label==='More tools'
      ?`<details class="nav-group nav-more" ${items.some(([key])=>key===ui.route)?'open':''}><summary>More tools</summary>${entries}</details>`
      :`<section class="nav-group"><h2>${label}</h2>${entries}</section>`;
  }).join('');
  const avatar=`<span class="avatar">${esc(ui.actor.initials)}</span>`;
  const flagged=d.tasks.some(t=>!t.done&&t.date<day());
  root.innerHTML=`<div class="shell ${ui.route==='overview'?'reviewer-overview-shell':''} ${ui.navOpen?'nav-open':''}">
    ${ui.navOpen?'<button class="nav-scrim" data-action="mobile-nav" aria-label="Close navigation"></button>':''}<aside class="sidebar"><div class="side-top"><a class="brand" href="/welcome"><img src="/mark.svg" width="35" height="35" alt=""><strong>BenchFlow</strong></a>
      <button class="workspace" data-action="workspace"><span class="tile teal">${icon('building',17)}</span><span class="workspace-copy"><strong>${esc(ui.live?store.lab:'Meridian Research Lab')}</strong><small>${ui.live?'Laboratory workspace':'Demo workspace'}</small></span>${icon('down',14)}</button></div>
      <nav class="nav-scroll" aria-label="Workspace navigation">${sidebar}</nav>
      <div class="side-bottom"><button class="identity" data-action="workspace">${avatar}<span class="identity-copy"><strong>${esc(ui.actor.name)}</strong><small>${esc(ui.actor.label)}</small></span>${icon('more',18)}</button></div></aside>
    <div class="frame"><header class="topbar"><div class="top-left"><button class="glyph mobile-nav" aria-label="Toggle navigation" aria-expanded="${ui.navOpen}" data-action="mobile-nav">${icon('menu')}</button><div class="crumb"><span>Workspace</span>${icon('chevron',13)}<strong>${title}</strong></div></div>
    <div class="top-controls"><a class="btn secondary lab-reference-entry" href="/lab/">Lab references</a><button class="search-trigger" aria-label="Search workspace" data-action="search">${icon('search',16)}<span>Search workspace</span><kbd>⌘ K</kbd></button>
    <button class="iconbtn ${ui.reminders&&flagged?'dot-badge':''}" aria-label="Notifications" data-action="notifications">${icon('bell',19)}</button><div class="top-separator"></div><button class="iconbtn" aria-label="Account" data-action="workspace">${avatar}</button></div></header>
    <main class="main" id="main" tabindex="-1">${content}</main></div>
  </div>`;
  restoreDraftFocus();
  drawHelix(document.querySelector('#helix'));
}
async function refresh(){
  const load=++version;
  try{
    const result=await store.list();
    if(load!==version)return;
    data=result;ui.loadError='';
  } catch(error){
    if(load!==version)return;
    ui.loadError=error.message;
  }
  render();
  if(ui.route==='review-sessions')await refreshReviews();
  if(ui.route==='students')await refreshStudents();
}
async function refreshStudents(){
  const requested=++rosterVersion;
  try {
    const roster=await store.studentRoster();
    if(requested!==rosterVersion||ui.route!=='students'||!isReviewer())return;
    ui.studentRoster=roster;
    ui.studentError='';
  } catch(error) {
    if(requested!==rosterVersion||ui.route!=='students'||!isReviewer())return;
    ui.studentError=error.message;
  }
  render();
}
async function refreshReviews(){
  updateIdentity();
  const load=++reviewVersion;
  try {
    const slots=await store.reviewSessions(ui.actor);
    if(load!==reviewVersion||ui.route!=='review-sessions')return;
    ui.reviewSlots=slots;ui.reviewError='';
  } catch(error) {
    if(load!==reviewVersion||ui.route!=='review-sessions')return;
    ui.reviewError=error.message;
  }
  render();
}
const ctx={ui, get data(){return workspaceData();}, render,refresh,refreshReviews,navigate,dialog,close,toast,isReviewer,disconnect:()=>stopLive()};
const workflow=createActions(ctx);
const actions={
  ...Object.fromEntries(validRoutes.map(route=>[route,()=>{
    if(route==='mentor'&&!ui.live&&!isReviewer()){
      dialog('Open mentor portal',`<p>Switch to the fictional mentor account to review submissions and publish schedules.</p>${btn('Switch to mentor','switch-role','','primary','mentor')}`);
      return;
    }
    navigate(route);
  }])),
  ...workflow.actions,
  'review-sessions':()=>navigate('review-sessions'),
  'select-student':id=>{
    if(!isReviewer()||!ui.studentRoster?.some(student=>student.id===id))return;
    ui.selectedStudent=id;
    render();
    document.querySelector('#student-activity')?.focus({preventScroll:true});
  },
  'refresh-students':refreshStudents,
  'order-requests':()=>navigate('order-requests'),
  'refresh-reviews':refreshReviews,
  'review-date':id=>{ui.reviewDate=id;render();},
  'review-prev':()=>stepReviewMonth(-1),
  'review-next':()=>stepReviewMonth(1),
  'mentor-focus':id=>{
    if(!isReviewer())return;
    const section=document.getElementById(id);
    if(!section)return;
    section.scrollIntoView({block:'start'});
    section.focus({preventScroll:true});
  },
  'student-tools':()=>{
    const tools=[
      ['calendar','Lab calendar','calendar'],['resources','Equipment reservations','boxes'],
      ['studio','Research studio','file'],['literature','Literature browser','book'],
      ['competition','Competition','trophy'],['settings','Settings','settings']
    ];
    dialog('More tools',`<div class="student-tool-menu">${tools.map(([id,label,glyph])=>btn(label,id,glyph)).join('')}
      <a class="btn secondary" href="/lab/">${icon('book',17)} Shared lab references</a></div>`);
  },
  'close':close, 'start-demo':()=>{ if(store.live){stopLive();ui.chat=[];ui.assistantDraft='';return store.logout().finally(()=>navigate(workspaceHome(ui.role)));}navigate(workspaceHome(ui.role));},
  'mobile-nav':()=>{ui.navOpen=!ui.navOpen;render();},
  'theme':()=>{ui.dark=!ui.dark;localStorage.setItem('benchflow.theme',ui.dark?'dark':'light');render();},
  'reminders':()=>{ui.reminders=!ui.reminders;localStorage.setItem('benchflow.reminders',ui.reminders?'on':'off');render();},
  'switch-role':id=>{
    if(ui.live || !actors[id])return;
    ui.chat=[];ui.assistantDraft='';ui.demoActorKey=id;localStorage.setItem('benchflow.demo.actor',id);
    updateIdentity();
    navigate(workspaceHome(ui.role));
    toast('Switched to '+actors[id].name+'.');
  },
  'switch-lab':id=>{ui.chat=[];ui.assistantDraft='';store.switchLab(id);navigate(workspaceHome(store.role));},
  'shared-section':id=>{
    if(!onSharedLab()||!['protocols','catalog'].includes(id))return;
    ui.sharedSection=id;
    const hash='#'+id;
    if(location.hash!==hash)history.pushState(null,'',hash);
    render();
    root.querySelector('[data-action="shared-section"][data-id="'+id+'"]')?.focus();
  },
  'protocol-sds':id=>{
    ui.catalogProtocol=id;ui.catalogQuery='';
    if(onSharedLab()){actions['shared-section']('catalog');return;}
    ui.safetyTab='catalog';navigate('lab-reports');
  },
  'safety-tab':id=>{ui.safetyTab=id;render();root.querySelector('[data-action="safety-tab"][data-id="'+CSS.escape(id)+'"]')?.focus();},
  'filter-task':id=>{ui.taskFilter=id;render();},
  'today':()=>{ui.taskFilter='Today';render();},
  'overdue':()=>{ui.taskFilter='Overdue';render();},
  'select-day':id=>{ui.selected=id;render();root.querySelector('[data-action="select-day"][data-id="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});},
  'calendar-today':()=>{ui.selected=day();render();},
  'calendar-prev':()=>shiftCalendar(-1),
  'calendar-next':()=>shiftCalendar(1),
  'ask-suggestion':id=>ask(id)
};
function shiftCalendar(direction){
  const date=parseDay(ui.selected);
  if(ui.calendarMode==='Month')ui.selected=day(0,new Date(date.getFullYear(),date.getMonth()+direction,1));
  else ui.selected=day(direction*(ui.calendarMode==='Week'?7:1),date);
  render();
}
async function ask(question){
  question=String(question||'').trim();if(!question)return;
  const workspace=workspaceData();
  const item=orderRequestText(question);
  let answer;
  if(item===undefined){
    answer=coachAnswer(question,workspace);
  } else if(!item){
    answer={text:'What would you like to request? Include the item and quantity.'};
  } else if(!workspace.projects.length){
    answer={text:'Set up My Project before recording an order request.'};
  } else if(workspace.projects.length>1){
    workflow.actions['new-order-request'](item);
    return;
  } else {
    const chat=ui.chat;
    const request=await workflow.recordOrderRequest(workspace.projects[0].id,item);
    if(ui.chat!==chat)return;
    answer={text:`Saved “${request.title}” for mentor review.`,recordId:request.id,
      sourceLabel:'View order requests',sourceAction:'order-requests'};
  }
  if(ui.assistantDraft.trim()===question)ui.assistantDraft='';
  ui.chat.push({role:'user',text:question},{role:'assistant',...answer});
  if(item&&workspace.projects.length)await refresh();
  else render();
}
const forms={
  ...workflow.forms,
  async auth(values,form){
    if(!store.configured)throw new Error('Supabase is not configured. Open the demo to continue.');
    ui.chat=[];ui.assistantDraft='';
    if(await store.auth(values.email,values.password,form.dataset.mode==='signup')){
      stopLive();stopLive=store.realtime();
      await refresh();navigate(workspaceHome(store.role));
    } else {
      dialog('Check your inbox','<p>Confirm your email, then return here to sign in.</p>'+btn('Sign in','signin','','primary'));
    }
  },
  'material-search':v=>{ui.materialQuery=v.query;ui.materialGroup=v.group;ui.materialStatus=v.status;render();},
  'catalog-search':v=>{ui.catalogQuery=v.query;ui.catalogProtocol=v.protocol;render();},
  'sds-search':values=>{ui.sdsQuery=values.query;render();},
  'search':values=>workflow.search(values.query),
  'ask':values=>ask(values.question),
  'literature-search':async values=>{
    ui.litQuery=values.query.trim();ui.litYear=values.year;
    ui.litSource=Object.hasOwn(paperSources,values.source)?values.source:'pubmed';
    if(!ui.litQuery)return;
    if(ui.litYear&&!/^\d{4}$/.test(ui.litYear))throw new Error('Enter a four-digit publication year.');
    paperSearch?.abort();
    const request=new AbortController();
    paperSearch=request;
    ui.litLoading=true;ui.litError='';ui.papers=[];render();
    try{
      const papers=await searchPapers(ui.litSource,ui.litQuery,ui.litYear,AbortSignal.any([request.signal,AbortSignal.timeout(12000)]));
      if(paperSearch===request)ui.papers=papers;
    } catch {
      if(paperSearch===request)ui.litError='Could not reach '+paperSources[ui.litSource]+'. Try again or add a link or PDF.';
    } finally {
      if(paperSearch===request){ui.litLoading=false;if(ui.route==='literature')render();}
    }
  }
};

document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');
  if(!button)return;
  const action=actions[button.dataset.action];
  if(!action)return;
  event.preventDefault();
  try{button.disabled=true;await action(button.dataset.id||'',button);}
  catch(error){toast(error.message);}
  finally {button.disabled=false;}
});
document.addEventListener('submit',async event=>{
  const form=event.target.closest('form[data-form]');
  if(!form)return;
  event.preventDefault();
  const handler=forms[form.dataset.form];
  if(!handler)return;
  const values=Object.fromEntries(new FormData(form));
  const controls=[...form.querySelectorAll('button')];
  const errorBox=form.querySelector('.form-error');
  try{controls.forEach(b=>b.disabled=true);if(errorBox)errorBox.textContent='';await handler(values,form,event.submitter);}
  catch(error){if(errorBox)errorBox.textContent=error.message;else toast(error.message);}
  finally{controls.forEach(b=>b.disabled=false);}
});
document.addEventListener('input',event=>{
  if(event.target.id==='question')ui.assistantDraft=event.target.value;
});
document.addEventListener('dragover',event=>{
  const zone=event.target.closest('.paper-drop');
  if(zone&&event.dataTransfer?.types.includes('Files'))event.preventDefault();
});
document.addEventListener('drop',event=>{
  const zone=event.target.closest('.paper-drop');
  if(!zone||!event.dataTransfer?.files.length)return;
  event.preventDefault();
  const input=zone.querySelector('input[type=file]');
  const dropped=new DataTransfer();
  dropped.items.add(event.dataTransfer.files[0]);
  input.files=dropped.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
});
document.addEventListener('change',event=>{
  const source=event.target;
  if(source.id==='lab-run-image') {
    const file=source.files[0];
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){toast('Choose a PNG, JPEG, or WebP image.');return;}
    if(ui.labRunUrl)URL.revokeObjectURL(ui.labRunUrl);
    ui.labRunUrl=URL.createObjectURL(file);
    render();
    root.querySelector('#lab-run-image')?.focus();
    return;
  }
  const key={calendar:'calendarMode',project:'projectFilter',event:'eventFilter','material-project':'materialProject','literature-project':'litProject'}[source.dataset.filter];
  if(key){ui[key]=source.value;render();}
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&ui.navOpen&&!modal.open){ui.navOpen=false;render();}if(!onSharedLab()&&(event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();actions.search();}});
addEventListener('popstate',()=>{
  ui.route=routeFromHash();ui.sharedSection=sharedSection();ui.navOpen=false;close();
  if(ui.route==='review-sessions'){ui.reviewSlots=null;ui.reviewError='';void refreshReviews();}
  if(ui.route==='students'&&isReviewer()){ui.studentRoster=null;ui.selectedStudent='';ui.studentError='';void refreshStudents();}
  if(ui.route==='literature')void store.cleanupPaperUploads().catch(()=>{});
  render();
});
addEventListener('resize',()=>drawHelix(document.querySelector('#helix')));
store.subscribe(refresh);
root.innerHTML='<main class="main" id="main"><p>Loading BenchFlow…</p></main>';
try{if(onSharedLab())render();else{await store.init();stopLive=store.realtime();await refresh();if(ui.route==='literature')void store.cleanupPaperUploads().catch(()=>{});}}
catch(error){ui.loadError=error.message;render();}
