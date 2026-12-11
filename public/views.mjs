import {protocolIndex, labMaterials, sdsCatalog, canUseCatalogSds, reviewMaterials, historicalRun} from './lab-reference.mjs';
import {icon} from './icons.mjs';
import {competitionCountdown,day,isStemWizardPortal,parseDay,pretty,stemWizardHelp,taskOrder,progress,briefing,isHttps,reportOutline,cultureDayLabel,cultureDay,cultureEndLabel,cultureIsActive,studentActivity} from './model.mjs';
import {actors,suppliers} from './demo.mjs';
import {paperCitation,paperSources} from './papers.mjs';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const btn = (label, action, glyph='', style='secondary', id='') => `<button class="btn ${style}" data-action="${action}" data-id="${esc(id)}">${glyph ? icon(glyph,17) : ''}${esc(label)}</button>`;
export const glyphBtn = (label,action,glyph,id='') => `<button class="glyph" aria-label="${esc(label)}" title="${esc(label)}" data-action="${action}" data-id="${esc(id)}">${icon(glyph,19)}</button>`;
export const pill = (label,tone='muted') => `<span class="pill ${tone}">${esc(label)}</span>`;
export const tag = status => pill(status,({Active:'teal',Approved:'teal',Verified:'teal',Submitted:'violet','Needs review':'amber','Changes requested':'amber',Overdue:'rose'})[status] || 'muted');
export const empty = (title,detail) => `<div class="empty">${icon('folder',23)}<strong>${esc(title)}</strong><span>${esc(detail)}</span></div>`;
export const header = (title,subtitle,action='') => `<section class="pagehead"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="head-actions">${action}</div></section>`;
const sub = (title,detail,action='') => `<header class="card-head"><div><h2>${esc(title)}</h2>${detail ? `<p>${esc(detail)}</p>` : ''}</div>${action}</header>`;
export const card = (title,detail,body,action='',cls='') => `<section class="card ${cls}">${sub(title,detail,action)}${body}</section>`;
export const list = children => `<div class="rows">${children}</div>`;
export const row = (glyph,tone,title,detail,actions='') => `<article class="row"><span class="tile ${tone}">${icon(glyph,19)}</span><div class="row-copy"><strong>${esc(title)}</strong><small>${esc(detail)}</small></div><div class="row-actions">${actions}</div></article>`;
const projectTitle=(data,id)=>data.projects.find(p=>p.id===id)?.title || 'Project';
const plainLink=(label,url)=>isHttps(url)?`<a class="btn secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('link',14)}</a>`:'';
const humanTime = time => time ? new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'}).format(new Date('2000-01-01T'+time)) : '';
export function taskRows(tasks,data,today=day(),showText=false,cultureTasks=new Map()) {
  if (!tasks.length) return empty('You’re all caught up','Tasks will appear here when they are scheduled.');
  return list(tasks.map(task => {
    const culture=cultureTasks.get(task.id);
    const title=culture?cultureHeading(culture.item,today,task.protocolId?task.title:culture.schedule.titles.join(' + ')||task.title):task.title;
    const detail=culture
      ? [humanTime(task.time),culture.item.title,culture.item.owner||'Unassigned'].filter(Boolean).join(' · ')
      : [projectTitle(data,task.projectId),task.date!==today?pretty(task.date):'',humanTime(task.time)].filter(Boolean).join(' · ');
    return `<article class="row task-row">
    <button class="check ${task.done ? 'checked' : ''}" aria-label="${task.done ? 'Reopen' : 'Complete'} ${esc(task.title)}" data-action="toggle-task" data-id="${esc(task.id)}">${task.done ? icon('check',14) : ''}</button>
    <button class="row-copy row-link ${task.done?'struck':''}" data-action="task" data-id="${esc(task.id)}"><strong>${esc(title)}</strong><small>${esc(detail)}</small></button>
    <div class="row-actions">${culture&&showText?'':pill(task.done?'Done':task.date<today?'Overdue':task.type,task.done?'teal':task.date<today?'rose':({'Cell culture':'teal',Experiment:'blue',Preparation:'violet',Safety:'amber'})[task.type]||'muted')}${showText?btn('Details','task','','secondary',task.id):glyphBtn('Task details','task','more',task.id)}</div>
  </article>`;
  }).join(''));
}
function weekStrip(selected) {
  const today = day();
  const d = parseDay(selected);
  const offset = (d.getDay()+6)%7;
  return `<div class="week-strip">${Array.from({length:7},(_,i)=>{
    const date=day(i-offset,d);
    return `<button data-action="select-day" data-id="${date}" class="day-cell ${date===selected?'selected':''}" ${date===selected?'aria-current="date"':''}><small>${pretty(date,{weekday:'short'})}</small><strong>${parseDay(date).getDate()}</strong><span class="${date===today?'dot':''}"></span></button>`;
  }).join('')}</div>`;
}
function deadlineRows(data,count=4) {
  return data.deadlines.length ? list([...data.deadlines].sort(taskOrder).slice(0,count).map(e=>`<article class="row deadline"><div class="date-tile"><small>${pretty(e.date,{month:'short'})}</small><strong>${parseDay(e.date).getDate()}</strong></div><div class="row-copy"><strong>${esc(e.title)}</strong><small>${esc(e.kind)}</small></div></article>`).join('')) : empty('No deadlines','');
}

export function overview(data,ui) {
  if(ui.role==='mentor'||ui.role==='admin')return mentorOverview(data,ui);
  const today=day();
  const {active,today:todayTasks,late,reservations}=briefing(data.projects,data.tasks,data.reservations,today);
  const completed = data.tasks.filter(t=>t.date===today&&t.done);
  const tasks = ui.taskFilter==='Upcoming' ? data.tasks.filter(t=>t.date>today&&!t.done).sort(taskOrder)
    : ui.taskFilter==='Overdue' ? late : [...todayTasks.slice().sort(taskOrder),...completed.sort(taskOrder)];
  const selected = ui.selected;
  const events = [...data.reservations.filter(x=>x.date===selected).map(x=>({title:x.equipment,detail:humanTime(x.start),tone:'violet',icon:'calendar'})),
    ...data.tasks.filter(x=>x.date===selected && !x.done).slice(0,2).map(x=>({title:x.title,detail:humanTime(x.time)||x.type,tone:'teal',icon:'clock'}))];
  const student=ui.role==='student';
  const project=data.projects[0];
  const stats = [
    ...(!student?[['Active projects',active.length,'folder','teal','In your workspace','projects']]:[]),
    ['Tasks today',todayTasks.length,'calendar','blue',completed.length ? completed.length+' completed' : 'On your schedule','today'],
    ['Overdue tasks',late.length,'alert','amber',late.length?'Needs attention':'All on track','overdue'],
    ['Reservations',reservations.length,'clock','violet',reservations[0]?'Next '+pretty(reservations[0].date):'No upcoming bookings','resources']
  ];
  return `<div class="overview">
    <section class="pagehead overview-head">
      <div><div class="date-label">${icon('calendar',15)} ${pretty(today,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</div><h1>Welcome back, ${esc(ui.actor.name.split(' ')[0]==='Dr.' ? ui.actor.name.split(' ')[1] : ui.actor.name.split(' ')[0])}.</h1><p>${student&&project?'Your project · '+esc(project.title):'Here’s what’s happening across your research today.'}</p></div>
      <div class="head-actions">${student&&project?btn('Go to My Project','projects','folder','primary'):btn('New project','new-project','plus','primary')}</div>
    </section>
    <section class="hero" aria-labelledby="briefing-title">
      <canvas id="helix" aria-hidden="true"></canvas>
      <div class="hero-content"><div class="hero-label">${icon('spark',15)} DAILY RESEARCH BRIEFING</div>
      <h2 id="briefing-title">${late.length?'A little prep goes a long way.':todayTasks.length?'Your lab day at a glance.':'You’re up to date.'}</h2>
      <p>${todayTasks.length ? `You have <strong>${todayTasks.length} ${todayTasks.length===1?'task':'tasks'} today</strong>` : 'You have no open tasks today'}${late.length ? ` and <strong>${late.length} overdue ${late.length===1?'item':'items'}</strong> to review` : ''}.${reservations[0]?`<br class="wide"> Your next reservation is the ${esc(reservations[0].equipment.toLowerCase())}.`:''}</p>
      ${btn('View briefing','briefing','spark','hero-btn')}</div>
    </section>
    <div class="stat-grid ${student?'student-stats':''}">${stats.map(([label,value,glyph,tone,detail,action])=>`<button class="stat" data-action="${action}"><span class="stat-top"><span class="tile ${tone}">${icon(glyph,19)}</span>${icon('chevron',14)}</span><strong>${value}</strong><span class="stat-label">${label}</span><small>${esc(detail)}</small></button>`).join('')}</div>
    <div class="overview-grid">
      <div class="stack">
        ${card('My tasks','Keep your research moving forward.',`<div class="tabs" role="group" aria-label="Filter tasks">${['Today','Upcoming','Overdue'].map(key=>`<button class="${ui.taskFilter===key?'active':''}" aria-pressed="${ui.taskFilter===key}" data-action="filter-task" data-id="${key}">${key}${key==='Today'?` <span>${todayTasks.length}</span>`:''}</button>`).join('')}</div>${taskRows(tasks,data)}`,btn('Add task','new-task','plus','secondary'),'tasks-card')}
        ${card('Project progress',student?'Tasks completed for your project.':'Track milestones across active studies.',list((student?data.projects:active).slice(0,4).map(p=>{
          const val=progress(data.tasks.filter(t=>t.projectId===p.id));
          return `<article class="row progress-row"><span class="tile ${esc(p.color)}">${icon('flask',19)}</span><button class="row-copy row-link" data-action="project" data-id="${esc(p.id)}"><strong>${esc(p.title)}</strong><small>${esc(p.stage || p.label || 'Project workflow')}</small></button><div class="progress-box"><span>${val}%</span><div class="bar"><i style="width:${val}%"></i></div></div></article>`;
        }).join('')) || empty('No active projects','Create a project to get started.'),student?'':btn('All projects','projects','','text'))}
      </div>
      <div class="stack">
        ${card('Lab calendar','',`<div class="calendar-mini"><div class="month-label">${pretty(selected,{month:'long',year:'numeric'})}</div>${weekStrip(selected)}
          ${events.length ? `<div class="calendar-mini-events">${events.map(e=>`<div><i class="${esc(e.tone)}"></i><strong>${esc(e.title)}</strong><small>${esc(e.detail)}</small></div>`).join('')}</div>` : `<p class="muted mini-empty">No events on ${pretty(selected)}.</p>`}
        </div>`,glyphBtn('Open full lab calendar','calendar','calendar'),'mini-calendar')}
        ${card('Upcoming deadlines','',deadlineRows(data,3),btn('View all','competition','','text'),'deadlines')}
        ${card('Tomorrow’s prep','',data.tasks.some(t=>t.date===day(1)&&t.type==='Preparation'&&!t.done)?list(data.tasks.filter(t=>t.date===day(1)&&t.type==='Preparation'&&!t.done).map(t=>row('boxes','teal',t.title,projectTitle(data,t.projectId),btn('Open','task','','text',t.id))).join('')):empty('No preparation tasks','Add prep tasks to surface them here.'))}
        ${card('Mentor updates','',data.feedback.length ? list(data.feedback.slice(-3).map(f=>row('message','teal',f.title,f.author+' · '+pretty(f.date))).join('')):empty('No announcements','Mentor updates will appear here.'))}
      </div>
    </div>
  </div>`;
}

export const studentNavigation = [
  ['projects','My Project','folder'],
  ['planner','Protocols','book'],
  ['samples','Cell Culture','sample'],
  ['lab-reports','Lab Reports','file']
];

export function studentShell(content,ui) {
  return `<div class="student-shell">
    <header class="student-header">
      <div class="student-header-inner">
        <a class="brand" href="/#/projects" data-action="projects"><img src="/mark.svg" width="32" height="32" alt=""><strong>BenchFlow</strong></a>
        <nav class="student-nav" aria-label="Student navigation">
          ${studentNavigation.map(([route,label,glyph])=>`<button class="student-link" ${ui.route===route?'aria-current="page"':''} data-action="${route}">${icon(glyph,17)}<span>${label}</span></button>`).join('')}
        </nav>
        <div class="student-account">
          ${btn('More tools','student-tools','menu')}
          <button class="iconbtn" aria-label="Account" data-action="workspace"><span class="avatar">${esc(ui.actor.initials)}</span></button>
        </div>
      </div>
    </header>
    <main class="main student-main" id="main" tabindex="-1">${content}</main>
  </div>`;
}

function studentFold(title,content){
  return `<details class="card student-fold"><summary>${esc(title)}</summary><div class="student-fold-body">${content}</div></details>`;
}

export function projectReviewLibrary(data,projectId,canShare=false) {
  const shared=(data.review_readings||[]).filter(item=>item.projectId===projectId);
  const papers=data.literature.filter(item=>item.projectId===projectId);
  const entries=[
    ...shared.slice().reverse().map(item=>row(item.url?'book':'file',item.url?'teal':'violet',item.title,
      [item.url?'Article':'Note',item.author,item.date?pretty(item.date):''].filter(Boolean).join(' · '),
      btn('Open','project-reading','','secondary',item.id))),
    ...papers.map(item=>row('book','teal',item.title,item.source||(item.attachment?'PDF':'Saved publication'),btn('Open','saved-paper','','secondary',item.id)))
  ];
  return card('Review library','',entries.length?list(entries.join('')):empty('No articles or notes yet',''),
    `<div class="control-set">${btn('Add paper','new-library-paper','plus','secondary',projectId)}
      ${canShare?btn('Share article or note','share-project-reading','','secondary',projectId):''}</div>`);
}

export function projects(data,ui={}) {
  if(ui.role==='student'){
    const project=data.projects[0];
    if(!project)return header('My Project','Set up your research project.',btn('Create project','new-project','plus','primary'));
    const cultures=data.samples.filter(cultureIsActive);
    const trackedCultures=cultures.filter(item=>item.cultureStart);
    const daySummary=!trackedCultures.length?'Day 0 not recorded':trackedCultures.length===1?cultureDayLabel(trackedCultures[0].cultureStart):trackedCultures.length+' tracked cultures';
    const today=day();
    const pending=data.tasks.filter(item=>item.date<=today&&!item.done).sort(taskOrder);
    const remaining=data.tasks.filter(item=>item.date>today||item.done).sort(taskOrder);
    return header(project.title,project.description||'',btn('Add task','new-task','plus','primary',project.id))
      +`<div class="overview-grid student-project-grid">
        <div class="stack">
          ${card('Today’s tasks','',pending.length?taskRows(pending,data):empty('You’re caught up',''))}
          ${remaining.length?studentFold('Upcoming and completed tasks',taskRows(remaining,data)):''}
          ${data.deadlines.length?studentFold('Deadlines',deadlineRows(data)):''}
          ${projectReviewLibrary(data,project.id)}
        </div>
        <div class="stack">${studentCompetitionCard(data.competitionDate)}<section class="card student-project-links" aria-label="Project shortcuts">
          <button class="student-shortcut" data-action="samples"><span class="tile teal">${icon('sample',20)}</span><span><strong>My cultures</strong><small>Cell culture day · ${esc(daySummary)}</small></span>${icon('chevron',16)}</button>
          ${cultures.length?list(cultures.map(item=>{
            const {titles}=cultureSchedule(data,item,today);
            const addition=titles.join(' + ')||(cultureDay(item.cultureStart,today)!==null?'No addition recorded for today':'');
            const heading=cultureHeading(item,today,addition);
            return `<button class="student-culture-item" data-action="sample" data-id="${esc(item.id)}"><strong>${esc(heading)}</strong><small>${esc(item.title)}</small></button>`;
          }).join('')):''}
          ${protocolIndex.length?`<details class="project-pdfs"><summary>${icon('book',17)} Protocol PDFs</summary><ul>
            ${protocolIndex.map(item=>`<li><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${item.n}. ${esc(item.title)}</a></li>`).join('')}
          </ul></details>`: ''}
          <button class="student-shortcut" data-action="review-sessions">${icon('calendar',17)}<strong>Review sessions</strong></button>
          <button class="student-shortcut" data-action="assistant">${icon('spark',17)}<strong>Research assistant</strong><small>Ask a question or request supplies</small></button>
          <button class="student-shortcut" data-action="literature">${icon('book',17)}<strong>Literature</strong></button>
          <button class="student-shortcut" data-action="project" data-id="${esc(project.id)}">${icon('folder',17)}<strong>Project details</strong>${icon('chevron',16)}</button>
        </section></div>
      </div>`;
  }
  return header('My projects','Create, organize, and track your research projects.',btn('New project','new-project','plus','primary'))+
    (data.projects.length ? `<div class="project-grid">${data.projects.map(p=>{
      const tasks=data.tasks.filter(t=>t.projectId===p.id), n=progress(tasks);
      return `<button class="card project-card" data-action="project" data-id="${esc(p.id)}"><span class="project-icon-line"><span class="tile ${esc(p.color)}">${icon('flask',22)}</span>${tag(p.status)}</span><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><span class="project-meta">${esc(p.stage||p.label||'Research project')}</span><span class="project-meta">${tasks.filter(t=>t.done).length} of ${tasks.length} tasks complete</span><span class="bar"><i style="width:${n}%"></i></span></button>`;
    }).join('')}</div>`:card('Projects','',empty('Start your first project','Protocols, tasks and documents can all link back to a project.')));
}
export function planner(data,ui) {
  const reviews=data.protocols.length?list(data.protocols.map(p=>row('file','violet',p.title,projectTitle(data,p.projectId)+' · Starts '+pretty(p.start),tag(p.status)+btn('Open','protocol','','secondary',p.id))).join('')):empty('No protocols submitted','');
  if(ui.role==='student'){
    return header('Protocols','',btn('Submit a protocol','new-protocol','upload','secondary'))
      +protocolIndexCard()
      +studentFold('My submissions',reviews);
  }
  return header('Experiment planner','Submit a source document and turn reviewed milestones into calendar tasks.',btn('Upload protocol','new-protocol','upload','primary'))
    +card('Protocol review','Schedules activate after mentor approval.',reviews)
    +protocolIndexCard()
    +historicalRunCard(ui)
    +card('Scheduled tasks','Completed work and outstanding responsibilities.',taskRows([...data.tasks].sort(taskOrder),data),btn('Add task','new-task','plus'),'spaced');
}
function protocolIndexCard() {
  if(!protocolIndex.length)return card('Lab protocol index','',empty('No protocol PDFs configured',''));
  return card('Lab protocol index','Open each protocol as its own PDF.',
    list(protocolIndex.map(p=>row('book','teal','Protocol '+p.n+' · '+p.title,
      p.pages+(p.pages===1?' page':' pages'),
      `<a class="btn secondary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open Protocol ${p.n} PDF">Open PDF</a>`+btn('View SDS','protocol-sds','shield','secondary',p.n))).join('')),'','spaced');
}

function historicalRunCard(ui) {
  if(!historicalRun)return '';
  const {start,end,recordedDays}=historicalRun;
  return card('Historical run log',
    `${pretty(start)}–${pretty(end,{month:'short',day:'numeric',year:'numeric'})} · ${recordedDays.length} dated entries`,
    `<div class="ref-controls">
      <p class="ref-count">Archived observations. Blank dates are unrecorded. This reference does not create planner tasks.</p>
      <details><summary>Dates with notes</summary><p class="ref-count">${recordedDays.map(date=>pretty(date)).join(' · ')}</p></details>
      <label class="ref-project">Open the original run log image from this device <input type="file" id="lab-run-image" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"></label>
      ${ui.labRunUrl?`<a class="btn secondary ref-image-link" href="${esc(ui.labRunUrl)}" target="_blank" rel="noopener noreferrer">Open image at full size</a>
        <img class="ref-log-image" src="${esc(ui.labRunUrl)}" alt="Historical run notes from September 24 through October 8, 2025">`:
        '<p class="ref-count">Select the screenshot to view the original notes.</p>'}
    </div>`,'','spaced');
}

export function calendar(data,ui) {
  const current=parseDay(ui.selected);
  const startOffset=ui.calendarMode==='Month' ? (new Date(current.getFullYear(),current.getMonth(),1).getDay()+6)%7 : (current.getDay()+6)%7;
  const start=ui.calendarMode==='Month' ? new Date(current.getFullYear(),current.getMonth(),1) : current;
  const length=ui.calendarMode==='Month'?42:7;
  const events=[...data.tasks.map(x=>({...x,kind:'Task',title:x.title})),
    ...data.reservations.map(x=>({...x,title:x.equipment,kind:'Reservation',time:x.start})),
    ...data.deadlines.map(x=>({...x,kind:'Deadline'}))]
    .filter(x=>(ui.role==='student' || !ui.projectFilter || x.projectId===ui.projectFilter)&&(!ui.eventFilter || ui.eventFilter===x.kind)).sort(taskOrder);
  const items=events.filter(e=>e.date===ui.selected);
  const options=data.projects.map(p=>`<option value="${esc(p.id)}" ${ui.projectFilter===p.id?'selected':''}>${esc(p.title)}</option>`).join('');
  const calendarBody=ui.calendarMode==='Day'?'':`<div class="calendar-grid">
    ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<span class="weekday">${x}</span>`).join('')}
    ${Array.from({length},(_,i)=>{
      const date=day(i-startOffset,start), cell=events.filter(x=>x.date===date);
      return `<button class="calendar-cell ${date===ui.selected?'active':''} ${ui.calendarMode==='Month' && parseDay(date).getMonth()!==current.getMonth()?'outside':''}" data-action="select-day" data-id="${date}"><strong>${parseDay(date).getDate()}</strong>${cell.slice(0,2).map(x=>`<span class="pill ${x.kind==='Reservation'?'violet':x.kind==='Deadline'?'amber':'teal'}">${esc(x.title)}</span>`).join('')}${cell.length>2?`<small>+${cell.length-2} more</small>`:''}</button>`;
    }).join('')}</div>`;
  return header('Lab calendar','Coordinate project tasks, reservations, and upcoming milestones.',btn('Add task','new-task','plus','primary'))+
    `<section class="card"><div class="calendar-toolbar"><div class="control-set">${glyphBtn('Previous period','calendar-prev','left')}<strong>${pretty(ui.selected,ui.calendarMode==='Day'?{month:'long',day:'numeric',year:'numeric'}:{month:'long',year:'numeric'})}</strong>${glyphBtn('Next period','calendar-next','chevron')}${btn('Today','calendar-today','','text')}</div><div class="control-set">${ui.role==='student'?'':`<select aria-label="Project" data-filter="project"><option value="">All projects</option>${options}</select>`}<select aria-label="Event type" data-filter="event">${['','Task','Reservation','Deadline'].map(t=>`<option value="${t}" ${ui.eventFilter===t?'selected':''}>${t||'All events'}</option>`).join('')}</select><select aria-label="Calendar view" data-filter="calendar">${['Day','Week','Month'].map(t=>`<option ${ui.calendarMode===t?'selected':''}>${t}</option>`).join('')}</select></div></div>${calendarBody}
    </section>`+card(pretty(ui.selected,{weekday:'long',month:'long',day:'numeric'}),'',items.length?list(items.map(x=>row(x.kind==='Task'?'check':x.kind==='Reservation'?'clock':'flag','teal',x.title,`${x.kind} · ${projectTitle(data,x.projectId)}${x.time?' · '+humanTime(x.time):''}`,x.kind==='Task'?btn('Details','task','','secondary',x.id):'')).join('')):empty('No events scheduled','Select another date or add an event.'),'','spaced');
}
export function reviewSessions(data,ui) {
  const title='Review Sessions';
  const refresh=btn('Refresh','refresh-reviews','','secondary');
  if(ui.reviewError)return header(title,'',refresh)+card('Could not load review sessions','',empty('Try refreshing',ui.reviewError));
  if(!ui.reviewSlots)return header(title,'')+'<p role="status">Loading review sessions…</p>';

  const upcoming=ui.reviewSlots.filter(slot=>slot.date+'T'+slot.time>ui.reviewNow).sort(taskOrder);
  if(ui.role==='student') {
    const own=upcoming.filter(slot=>slot.status==='mine');
    const others=upcoming.filter(slot=>slot.status!=='mine');
    const sessionRow=(slot,action)=>row('calendar','teal',pretty(slot.date,{weekday:'long',month:'long',day:'numeric'}),
      [humanTime(slot.time),slot.mentor].join(' · '),action);
    return header(title,'Pick an open time for your project group. Slots are first come, first served. All times Pacific.',refresh)+
      card('Your group’s bookings','',own.length?list(own.map(slot=>sessionRow(slot,
        btn('Cancel booking','cancel-review','','secondary',slot.id))).join('')):empty('No upcoming bookings',''))+
      card('Choose a day','',others.length?list(others.map(slot=>sessionRow(slot,slot.status==='open'
        ?data.projects.length?btn('Sign up','book-review','','primary',slot.id):pill('Project required')
        :pill('Booked'))).join('')):empty('No other days available','Check again after your mentor posts more dates.'),'','spaced');
  }

  const current=parseDay(ui.reviewDate);
  const first=new Date(current.getFullYear(),current.getMonth(),1);
  const offset=(first.getDay()+6)%7;
  const byDate=new Map();
  for(const slot of ui.reviewSlots) {
    const entries=byDate.get(slot.date)||[];
    entries.push(slot);
    byDate.set(slot.date,entries);
  }
  const cells=Array.from({length:42},(_,index)=>{
    const date=day(index-offset,first);
    const scheduled=byDate.get(date)||[];
    return `<button class="calendar-cell ${date===ui.reviewDate?'active':''} ${parseDay(date).getMonth()!==current.getMonth()?'outside':''}"
      data-action="review-date" data-id="${date}" aria-pressed="${date===ui.reviewDate}">
      <strong>${parseDay(date).getDate()}</strong>${scheduled.slice(0,2).map(slot=>
        `<span class="review-calendar-entry">${esc(slot.group||'Open slot')}</span>`).join('')}
      ${scheduled.length>2?`<small>+${scheduled.length-2} more</small>`:''}</button>`;
  }).join('');
  const selected=byDate.get(ui.reviewDate)||[];
  return header(title,'Review slots and project groups. All times Pacific.',
    refresh+btn('Open a day','new-review','plus','primary'))+
    `<section class="card review-calendar"><div class="calendar-toolbar"><div class="control-set">
      ${glyphBtn('Previous month','review-prev','left')}
      <strong>${pretty(ui.reviewDate,{month:'long',year:'numeric'})}</strong>
      ${glyphBtn('Next month','review-next','chevron')}
    </div></div><div class="calendar-grid">
      ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(label=>`<span class="weekday">${label}</span>`).join('')}${cells}
    </div></section>`+
    card(pretty(ui.reviewDate,{weekday:'long',month:'long',day:'numeric'}),'',
      selected.length?list(selected.map(slot=>row('calendar',slot.group?'violet':'teal',slot.group||'Open slot',
        [humanTime(slot.time),slot.mentor].join(' · '),
        slot.canManage&&slot.status==='open'&&upcoming.includes(slot)?btn('Remove slot','remove-review','','secondary',slot.id):'')).join(''))
      :empty('No review slots',''),'','spaced');
}

export const nav = [
  ['WORKSPACE',[
    ['overview','Overview','dashboard'],['students','Students','users'],['projects','My Projects','folder'],['planner','Protocols','flask'],
    ['samples','Cell Culture','sample'],['review-sessions','Review Sessions','users'],['lab-reports','Lab Reports','file'],
    ['literature','Literature','book'],['order-requests','Order Requests','boxes'],['assistant','Research Assistant','spark']
  ]],
  ['More tools',[
    ['calendar','Lab Calendar','calendar'],['resources','Lab Resources','boxes'],['studio','Research Studio','file'],
    ['mentor','Mentor Portal','users'],['settings','Settings','settings']
  ]]
];
export function studio(data) {
  return header('Research studio','Develop a research plan or report and share it for mentor review.',btn('New document','new-document','plus','primary'))+
    card('Your documents','Plans, reports, and review status.',data.documents.length?list(data.documents.map(d=>row('file',d.kind==='Plan'?'teal':'violet',d.title,d.kind+' · '+projectTitle(data,d.projectId),tag(d.status)+btn('Open','document','','secondary',d.id))).join('')):empty('No documents yet','Create a research plan or report from a structured outline.'));
}
const safetyTabs = [['catalog','SDS catalog'],['project','My SDS files'],['materials','Materials']];
const catalogType = {cited:'Report-cited SDS',candidate:'Supplier candidate',historical:'Historical reference',lookup:'Supplier lookup',regional:'Regional supplier SDS',label:'Check stock label'};
export function materialProject(data, ui) {
  return data.projects.find(p=>p.id===ui.materialProject)?.id || data.projects[0]?.id || '';
}

function materialsTracker(data, ui) {
  const project = materialProject(data, ui);
  const groups = [...new Set(labMaterials.map(item=>item.group))];
  const query = ui.materialQuery.trim().toLowerCase();
  const inventory = reviewMaterials(project, data.material_labels, data.sds);
  const matches = inventory.filter(item =>
    (!ui.materialGroup || item.group === ui.materialGroup)
    && (!ui.materialStatus || item.status === ui.materialStatus || (ui.materialStatus === 'Check first' && item.priority && item.status !== 'Verified'))
    && [item.title,item.group,item.note,item.label?.manufacturer,item.label?.product,item.label?.formulation,sdsCatalog.filter(s=>(s.materialId||s.id)===item.id).map(s=>s.product).join(' ')].join(' ').toLowerCase().includes(query)
  );
  const options=(labels,selected)=>labels.map(label=>`<option ${label===selected?'selected':''}>${esc(label)}</option>`).join('');
  const filters=`<form class="ref-filters" data-form="material-search">
    <label>Search materials<input type="search" name="query" value="${esc(ui.materialQuery)}" placeholder="Name or product number"></label>
    <label>Material group<select name="group"><option value="">All groups</option>${options(groups,ui.materialGroup)}</select></label>
    <label>Review status<select name="status"><option value="">All statuses</option>${options(['Check first','Needs label','Needs SDS','Needs review','Verified'],ui.materialStatus)}</select></label>
    <button class="btn primary">Filter</button>
  </form>`;
  const scope=ui.role==='student'&&project?`<p class="ref-count">Stock and SDS records for ${esc(projectTitle(data,project))}.</p>`:data.projects.length?`<label class="ref-project">Project <select data-filter="material-project" aria-label="Materials tracker project">${data.projects.map(p=>`<option value="${esc(p.id)}" ${p.id===project?'selected':''}>${esc(p.title)}</option>`).join('')}</select></label>`:'<p>Create a project to record stock and SDS checks.</p>';
  return card('Lab materials','Check stock labels and SDS progress for your project.',
    `<div class="ref-controls">${scope}${filters}<p class="ref-count">${matches.length} of ${inventory.length} materials · ${inventory.filter(item=>item.status==='Verified').length} verified</p></div>`
    +(matches.length?list(matches.map(item=>`<article class="row ref-row"><span class="tile ${item.priority?'amber':'teal'}">${icon('boxes',18)}</span><div class="row-copy">
      <strong>${esc(item.title)}</strong><small>${esc(item.group)} · ${esc(item.source||(item.page?'Report p. '+item.page:'Historical run log'))}${item.priority?' · Check first':''}</small>
      ${item.label?`<small>Recorded stock · ${esc([item.label.manufacturer,item.label.product,item.label.formulation].join(' · '))}</small>`:''}${item.note?`<p>${esc(item.note)}</p>`:''}
      </div><div class="row-actions ref-actions">${tag(item.status)}${item.records.length?btn('View SDS','material-documents','','secondary',item.id):''}
      ${btn('Review material','review-material','','secondary',item.id)}</div></article>`).join('')):empty('No matching materials','Change the filters to see more entries.')),btn('Export tracker','export-materials','file'),'spaced');
}

function supplierCatalog(ui, allowProjectActions=true) {
  const query=(ui.catalogQuery||'').trim().toLowerCase();
  const protocol=Number(ui.catalogProtocol)||0;
  const matches=sdsCatalog.filter(item=>(!protocol||item.protocols.includes(protocol))
    && [item.title,item.manufacturer,item.product,item.formulation,item.cas,item.reference,item.note].join(' ').toLowerCase().includes(query));
  return card('Lab SDS catalog','Browse SDS records and stock label checks. Confirm the supplier, catalog number, formulation, and region before using an SDS.',
    `<form class="ref-filters catalog-filters" data-form="catalog-search">
      <label>Search SDS catalog<input type="search" name="query" value="${esc(ui.catalogQuery)}" placeholder="Chemical name, manufacturer, or product number"></label>
      <label>Protocol<select name="protocol"><option value="">All protocols</option>${protocolIndex.map(item=>`<option value="${item.n}" ${protocol===item.n?'selected':''}>Protocol ${item.n} · ${esc(item.title)}</option>`).join('')}</select></label>
      <button class="btn primary">${icon('search',17)} Filter</button>
    </form><p class="ref-count catalog-count">${matches.length} entries</p>`
    +(matches.length?list(matches.map(item=>`<article class="row ref-row"><span class="tile teal">${icon('shield',18)}</span><div class="row-copy">
      <strong>${esc(item.title)}</strong><small>${esc([item.manufacturer,item.product,item.formulation,item.cas].filter(Boolean).join(' · '))}</small>${item.protocols.length?`<small>${item.protocols.length===1?'Protocol':'Protocols'} ${item.protocols.join(', ')}</small>`:''}${item.note?`<p>${esc(item.note)}</p>`:''}
      </div><div class="row-actions ref-actions">${pill(catalogType[item.kind],['historical','label','regional'].includes(item.kind)?'amber':'muted')}${plainLink(item.link,item.url)}
      ${allowProjectActions && canUseCatalogSds(item)?btn('Add to project','catalog-sds','plus','secondary',item.id):''}</div></article>`).join('')):empty('No matching catalog entries','Try a material name or product number.'))
    +`<div class="ref-controls"><h3>Supplier directories</h3><div class="buttons">${suppliers.map(([name,url])=>plainLink(name,url)).join('')}</div></div>`,'','spaced');
}
export function labReference(ui) {
  const showCatalog = ui.sharedSection === 'catalog';
  return `<main class="main lab-reference-page" id="main">
    <header class="lab-reference-header">
      <a class="brand" href="/lab/"><img src="/mark.svg" width="35" height="35" alt=""><strong>BenchFlow</strong></a>
      <a class="btn secondary" href="/">Project workspace</a>
    </header>
    ${header('Lab references','Browse the lab protocol index and supplier Safety Data Sheets.')}
    <div class="safety-tabs" role="group" aria-label="Lab reference views">
      ${[['protocols','Protocol index'],['catalog','Lab Reports']].map(([id,label])=>
        `<button class="btn ${ui.sharedSection===id?'primary':'secondary'}" aria-pressed="${ui.sharedSection===id}" data-action="shared-section" data-id="${id}">${label}</button>`).join('')}
    </div>
    ${showCatalog?'<h2 class="lab-report-shared-title">Lab Reports</h2>'+supplierCatalog(ui,false):protocolIndexCard()+historicalRunCard(ui)}
  </main>`;
}

export function labReports(data,ui) {
  const query = ui.sdsQuery.toLowerCase().trim();
  const matches=data.sds.filter(s=>[s.title,s.cas,s.manufacturer,s.product,s.formulation,projectTitle(data,s.projectId)].join(' ').toLowerCase().includes(query));
  const tabs = `<div class="safety-tabs" role="group" aria-label="Lab Reports views">${safetyTabs.map(([id,label])=>`<button class="btn ${ui.safetyTab===id?'primary':'secondary'}" aria-pressed="${ui.safetyTab===id}" data-action="safety-tab" data-id="${id}">${id==='project'&&ui.role!=='student'?'Project SDS files':label}</button>`).join('')}</div>`;
  const content = ui.safetyTab==='materials' ? materialsTracker(data,ui) : ui.safetyTab==='catalog' ? supplierCatalog(ui) :
    card('Project SDS library','Search by chemical, CAS, manufacturer, product, formulation, or project.',`<form class="inline-form search-form" data-form="sds-search"><label class="sr" for="sds-query">Search SDS library</label><input id="sds-query" name="query" value="${esc(ui.sdsQuery)}" placeholder="Search documents…"><button class="btn primary">${icon('search',17)} Search</button></form>`+
    (matches.length?list(matches.map(s=>row('shield',s.status==='Verified'?'teal':'amber',s.title,`${s.manufacturer} · ${s.product} · ${s.cas || 'CAS not recorded'} · ${projectTitle(data,s.projectId)}`,tag(s.status)+btn('Details','sds','','secondary',s.id))).join('')):empty('No matching SDS records','Try another search or add an official document.')),btn('Print SDS index','print-sds','file'));
  return header('Lab Reports','',ui.safetyTab==='project'?btn('Add SDS','new-sds','plus','primary'):'')+tabs+content;
}
export const safety = labReports;

export function resources(data) {
  return header('Lab resources','Reserve shared equipment and identify overlapping bookings.',btn('Reserve equipment','reserve','plus','primary'))+
    card('Equipment reservations','Bookings use the lab’s local date and time.',data.reservations.length?list([...data.reservations].sort(taskOrder).map(r=>row('clock','violet',r.equipment,`${pretty(r.date)} · ${humanTime(r.start)}–${humanTime(r.end)} · ${projectTitle(data,r.projectId)}`)).join('')):empty('No bookings yet','Reserve equipment for one of your projects.'))+
    card('Resource roadmap','',list(row('boxes','teal','Inventory, bench assignments, and training qualifications','Planned')),'','spaced');
}
function historicalCultureNotes(student=false) {
  if(!historicalRun)return '';
  const {start,end,notes}=historicalRun;
  const duration=cultureDay(start,end);
  const dates=Array.from({length:duration+1},(_,offset)=>day(offset,parseDay(start)));
  const content=`<div class="culture-history">
      <p>A/A and EEM are written as they appeared in the log.</p>
      <table><caption class="sr">Dated observations from the September–October 2025 culture run</caption>
        <thead><tr><th scope="col">Run day</th><th scope="col">Date</th><th scope="col">Recorded note</th></tr></thead>
        <tbody>${dates.map((date,index)=>`<tr><th scope="row">Day ${index}</th><td><time datetime="${date}">${pretty(date)}</time></td><td class="${notes[date]?'':'muted'}">${esc(notes[date]||'No note recorded')}</td></tr>`).join('')}</tbody>
      </table>
    </div>`;
  const datesLabel=pretty(start)+'–'+pretty(end,{month:'short',day:'numeric',year:'numeric'});
  return student?studentFold('Historical culture run · '+datesLabel,content):card('Historical culture run',datesLabel+' · Archived observations',content,'','spaced');
}

function cultureSchedule(data,item,today) {
  const elapsed=cultureDay(item.cultureStart,today);
  const plan=data.protocols.find(plan=>plan.id===item.cultureProtocolId&&plan.projectId===item.projectId&&plan.status==='Approved');
  const addition=item.cultureAdditions?.[elapsed];
  const titles=elapsed===null?[]:typeof addition==='string'&&addition.trim()
    ? [addition]
    : (plan?.milestones||[]).filter(milestone=>milestone.offset===elapsed).map(milestone=>milestone.title);
  return {plan,titles};
}

function cultureHeading(item,today,addition) {
  return [cultureDayLabel(item.cultureStart,today),addition].filter(Boolean).join(' — ');
}

export function samples(data,ui={}) {
  const today=day();
  const cultures=data.samples.filter(cultureIsActive);
  const ended=data.samples.filter(item=>!cultureIsActive(item));
  const canEditAdditions=['mentor','admin'].includes(ui.role);
  const dayRows=cultures.length?list(cultures.map(item=>{
    const schedule=cultureSchedule(data,item,today);
    const detail=cultureHeading(item,today,schedule.titles.join(' + '));
    return `<article class="row">
      <span class="tile teal">${icon('sample',19)}</span>
      <button class="row-copy row-link" data-action="sample" data-id="${esc(item.id)}">
        <strong>${esc(item.title)}</strong><small>${esc([detail,ui.role==='student'?ui.actor?.name:item.owner].filter(Boolean).join(' · '))}</small>
      </button><div class="row-actions">
      ${(schedule.plan?btn('Open approved plan','protocol','file','secondary',schedule.plan.id):'')+
      (canEditAdditions&&cultureDay(item.cultureStart,today)!==null&&!schedule.titles.length
        ? btn('Set addition','culture-addition','','secondary',item.id)
        : '')}</div></article>`;
  }).join('')):empty('No active cultures','');
  return header('Cell Culture','',btn('Add culture','new-sample','plus','primary'))+
    card('Cell culture day',pretty(today,{month:'long',day:'numeric',year:'numeric'}),dayRows)+
    (ended.length?studentFold('Ended cultures',list(ended.map(item=>row('sample','blue',item.title,
      cultureEndLabel(item),
      btn('Open','sample','','secondary',item.id))).join(''))):'')+
    historicalCultureNotes(ui.role==='student');
}
function studentCompetitionCard(event) {
  const countdown=competitionCountdown(event?.date);
  const hasPortal=isStemWizardPortal(event?.portal);
  return card('Competition',event?.title||'',`<div class="competition-countdown">
    ${countdown?`<p class="countdown-value">${esc(countdown)}</p><p>${esc(pretty(event.date,{month:'long',day:'numeric',year:'numeric'}))}</p>`:''}
    <div class="control-set">${btn(event?'Edit competition':'Set competition date','set-competition','calendar','secondary')}
      ${plainLink(hasPortal?'Open STEM Wizard':'STEM Wizard help',hasPortal?event.portal:stemWizardHelp)}</div>
    </div>`);
}

export function competition(data,ui) {
  if(ui.role!=='student')return '';
  return header('Competition','',btn('Back to My Project','projects','','secondary'))+
    (data.projects.length?studentCompetitionCard(data.competitionDate):card('Competition','',empty('Create your project to set a competition date','')))+
    card('Upcoming deadlines','',deadlineRows(data,100),btn('Add deadline','new-deadline','plus','secondary'),'spaced');
}
function pendingReviews(data) {
  return [...data.protocols.filter(x=>x.status==='Submitted').map(x=>[x,'protocol','Protocol']),
    ...data.documents.filter(x=>x.status==='Submitted').map(x=>[x,'document',x.kind]),
    ...data.sds.filter(x=>x.status!=='Verified').map(x=>[x,'sds','SDS'])];
}

function trackedCultures(samples) {
  return samples.filter(culture=>culture.cultureStart&&cultureIsActive(culture))
    .sort((a,b)=>(a.owner||'').localeCompare(b.owner||'')||a.title.localeCompare(b.title));
}

function mentorCultures(data,today) {
  const cultures=trackedCultures(data.samples);
  const entries=cultures.map(item=>{
    const schedule=cultureSchedule(data,item,today);
    const missing=cultureDay(item.cultureStart,today)!==null&&!schedule.titles.length;
    return `<button class="mentor-culture-row" data-action="${missing?'culture-addition':'sample'}" data-id="${esc(item.id)}">
      <span class="culture-info"><strong>${esc(cultureHeading(item,today,schedule.titles.join(' + ')))}</strong>
        <span>${esc(item.owner||'Unassigned')}</span>
        <small>${esc(item.title)}</small>
        ${missing?'<small class="culture-addition-link">Set addition</small>':''}
      </span>
    </button>`;
  }).join('');
  return card('Cultures','',
    entries?list(entries):empty('No tracked cultures','Record Day 0 on a culture to see it here.'),
    btn('View all','samples','','secondary'),'mentor-cultures');
}

export function mentorOverview(data,ui) {
  const today=day();
  const summary=briefing(data.projects,data.tasks,data.reservations,today);
  const reviewCount=pendingReviews(data).length;
  const cultures=trackedCultures(data.samples).map(item=>({item,schedule:cultureSchedule(data,item,today)}));
  const cultureTasks=new Map();
  for(const task of data.tasks.filter(task=>task.date===today)) {
    const matches=cultures.filter(({item,schedule})=>item.projectId===task.projectId&&
      (task.sampleId?item.id===task.sampleId:task.protocolId&&schedule.plan?.id===task.protocolId&&schedule.titles.includes(task.title)));
    if(matches.length===1&&(task.type==='Cell culture'||matches[0].schedule.titles.length)) {
      cultureTasks.set(task.id,matches[0]);
    }
  }
  const scheduledCultures=cultures.filter(culture=>culture.schedule.titles.length&&![...cultureTasks.values()].includes(culture));
  const todayRows=scheduledCultures.length?list(scheduledCultures.map(({item,schedule})=>
    row('calendar','teal',cultureHeading(item,today,schedule.titles.join(' + ')),
      [item.title,item.owner||'Unassigned'].join(' · '),btn('Details','sample','','secondary',item.id))).join('')):'';
  const dateLabel=pretty(today,{weekday:'short',month:'short',day:'numeric'});
  const stats=[
    [summary.today.length,'Tasks today','mentor-focus','mentor-today',''],
    [summary.late.length,'Overdue tasks','mentor-focus','mentor-overdue',summary.late.length?'mentor-alert':''],
    [cultures.length,'Tracked cultures','mentor-focus','mentor-cultures','mentor-accent'],
    [reviewCount,'Awaiting review','mentor','','mentor-lavender']
  ];
  return `<div class="mentor-dashboard">
    <header class="mentor-intro">
      <div><h1>Welcome, ${esc(ui.actor.name)}.</h1>
      <p>${esc(dateLabel)} <span aria-hidden="true">·</span> ${summary.today.length} ${summary.today.length===1?'task':'tasks'} today
        <span aria-hidden="true">·</span> <strong class="${summary.late.length?'mentor-alert':''}">${summary.late.length} overdue</strong></p></div>
      <div class="head-actions">${btn('Open calendar','calendar','calendar')}${btn('Review sessions','review-sessions','users')}${btn('Add task','new-task','plus','primary')}</div>
    </header>
    <div class="mentor-stats">${stats.map(([n,label,action,id,tone])=>`<button class="mentor-stat card" data-action="${action}" data-id="${id}">
      <strong class="${tone}">${n}</strong><span>${label}</span></button>`).join('')}</div>
    <div class="mentor-grid">
      <div class="stack">
        <div id="mentor-today" tabindex="-1">${card('Today','',todayRows+(summary.today.length||!todayRows?taskRows([...summary.today].sort(taskOrder),data,today,true,cultureTasks):''),pill(dateLabel))}</div>
        <div id="mentor-overdue" tabindex="-1">${card('Overdue tasks','',taskRows(summary.late,data,today,true))}</div>
      </div>
      <div class="stack mentor-right">
        <div id="mentor-cultures" tabindex="-1">${mentorCultures(data,today)}</div>
        ${card('Daily briefing','',`<div class="mentor-brief-body"><p>See upcoming tasks, overdue items, and the next reservation.</p>${btn('View briefing','briefing','spark')}</div>`,'','mentor-brief')}
        ${card('Upcoming deadlines','',deadlineRows(data,3),btn('Add deadline','new-deadline','plus','secondary'))}
      </div>
    </div>
  </div>`;
}

export function mentor(data) {
  const approvals=pendingReviews(data);
  const overdue=data.tasks.filter(t=>t.date<day()&&!t.done);
  return header('Mentor portal','Review submissions and prioritize outstanding work.',btn('Post announcement','new-announcement','message','primary'))+
    `<div class="overview-grid"><div class="stack">${card('Review queue',`${approvals.length} pending ${approvals.length===1?'item':'items'}`,approvals.length?list(approvals.map(([x,action,kind])=>row('file','violet',x.title,kind+' · '+projectTitle(data,x.projectId),btn('Review',action,'','secondary',x.id))).join('')):empty('Queue is clear','New submissions will appear here.'))}${card('Overdue responsibilities','',taskRows(overdue,data))}</div><div class="stack">${mentorCultures(data,day())}${card('Handoff requests','',data.handoffs.length?list(data.handoffs.map(h=>row('users','amber',h.title,h.requester+' · '+h.status,btn('Open','handoff','','secondary',h.id))).join('')):empty('No requests','Student assistance requests appear here.'))}${card('Upcoming deadlines','',deadlineRows(data))}</div></div>`;
}
export function students(data,ui) {
  const title=header('Students','Active work and literature by student.',btn('Refresh','refresh-students','','secondary'));
  if(ui.studentError)return title+empty('Could not load students',ui.studentError);
  if(!ui.studentRoster)return title+'<p role="status">Loading students…</p>';
  const roster=ui.studentRoster;
  if(!roster.length)return title+card('Lab roster','',empty('No students yet',''));
  const selected=roster.find(student=>student.id===ui.selectedStudent);
  const project=data.projects.find(item=>item.id===selected?.projectId);
  const people=card('Lab roster','',list(roster.map(student=>`<button class="roster-student"
    data-action="select-student" data-id="${esc(student.id)}" aria-pressed="${student.id===selected?.id}">
    <strong>${esc(student.name)}</strong><small>${esc(student.projectId?projectTitle(data,student.projectId):'No project yet')}</small>
    </button>`).join('')));
  if(!selected)return title+`<div class="student-roster-grid">${people}${card('Student activity','',empty('Select a student',''))}</div>`;
  const {cultures,protocols,experiments}=studentActivity(data,selected);
  const cultureRows=cultures.map(item=>row('sample','teal',item.title,cultureDayLabel(item.cultureStart),btn('Open','sample','','secondary',item.id)));
  const experimentRows=[
    ...experiments.map(item=>row('flask','blue',item.title,pretty(item.date),btn('Open','task','','secondary',item.id))),
    ...protocols.map(item=>row('file','violet',item.title,item.status,btn('Open','protocol','','secondary',item.id)))
  ];
  return title+`<div class="student-roster-grid">${people}
    <div class="stack" id="student-activity" tabindex="-1" aria-label="Student activity">
      ${card(selected.name,project?.title||'No project yet','',project?btn('Project details','project','','secondary',project.id):'')}
      ${card('Active cultures','',cultureRows.length?list(cultureRows.join('')):empty('No active cultures',''))}
      ${card('Active experiments','',experimentRows.length?list(experimentRows.join('')):empty('No active experiments',''))}
      ${project?projectReviewLibrary(data,project.id,true):''}
    </div></div>`;
}

export function literature(data,ui) {
  const project=data.projects.find(item=>item.id===ui.litProject)||data.projects[0];
  const title=header('Literature','Find papers and share notes and PDFs with your project.',project?btn('Add paper','new-library-paper','plus','primary',project.id):'');
  const projectControl=ui.role==='student'||data.projects.length<2?'':`<label class="library-project-label">Project
    <select data-filter="literature-project">${data.projects.map(p=>`<option value="${esc(p.id)}" ${p.id===project?.id?'selected':''}>${esc(p.title)}</option>`).join('')}</select></label>`;
  const search=card('Find papers','',`<form class="inline-form search-form" data-form="literature-search">
    <label class="sr" for="lit-source">Database</label><select id="lit-source" name="source">${Object.entries(paperSources).map(([key,label])=>
      `<option value="${key}" ${key===ui.litSource?'selected':''}>${esc(label)}</option>`).join('')}</select>
    <label class="sr" for="lit-q">Search publications</label><input id="lit-q" name="query" maxlength="200" required value="${esc(ui.litQuery)}" placeholder="Title, keyword, or DOI">
    <label class="sr" for="lit-year">Publication year</label><input id="lit-year" name="year" type="number" min="1900" max="2100" value="${esc(ui.litYear)}" placeholder="Year">
    <button class="btn primary">Search</button><p class="form-error" role="alert"></p></form>`+
    (ui.litLoading?empty('Searching '+paperSources[ui.litSource],''):ui.litError?empty('Search unavailable',ui.litError):
      ui.papers.length?list(ui.papers.map((paper,index)=>row('book','teal',paper.title,paperCitation(paper),btn('Open','paper','','secondary',index))).join('')):
      ui.litQuery?empty('No matches','Try a broader query.'):'' ));
  return title+`<div class="stack">${projectControl}
    ${project?projectReviewLibrary(data,project.id,ui.role!=='student'):''}
    ${search}</div>`;
}

export function orderRequests(data,ui) {
  const requests=[...(data.order_requests||[])].reverse();
  return header('Order requests','Supply requests saved for mentor review.',btn('New request','new-order-request','plus','primary'))+
    card(ui.role==='student'?'Project requests':'Requests by project','',requests.length?list(requests.map(request=>{
      const detail=[projectTitle(data,request.projectId),request.requester,pretty(request.date)].filter(Boolean).join(' · ');
      const review=ui.role==='student'||request.status==='Reviewed'?'':`<form data-form="review-order" data-id="${esc(request.id)}">
        <button class="btn secondary">Mark reviewed</button><p class="form-error" role="alert"></p></form>`;
      return row('boxes','teal',request.title,detail,tag(request.status)+review);
    }).join('')):empty('No order requests yet',''));
}

export function assistant(data,ui) {
  return header('Research assistant','Ask about your project or record supplies you need.',
    btn('Order requests','order-requests','boxes','secondary'))+
    card('Ask BenchFlow','',`<div class="chat">
      <div aria-live="polite">${ui.chat.map(m=>`<div class="chat-message ${m.role}"><strong>${m.role==='user'?'You':'BenchFlow'}</strong><p>${esc(m.text)}</p>${m.recordId?btn(m.sourceLabel,m.sourceAction,'','text',m.recordId):m.projectId?btn('Open source project','project','','text',m.projectId):''}</div>`).join('')}</div>
      <form class="inline-form" data-form="ask"><label class="sr" for="question">Ask BenchFlow</label><input id="question" name="question" maxlength="320" required value="${esc(ui.assistantDraft)}" placeholder="I want to order two boxes of gloves"><button class="btn primary">Send</button><p class="form-error" role="alert"></p></form>
      <div class="suggestions">${['What do I need to do today?','What parts of my research plan need work?'].map(q=>btn(q,'ask-suggestion','','secondary',q)).join('')}</div>
    </div>`);
}
export function settings(data,ui) {
  return header('Settings','Manage your workspace, appearance, and notifications.')+
    card('Workspace',ui.live?ui.actor.label:'Fictional demo lab. Changes are saved in this browser.',`<div class="padded buttons">${ui.live?btn('Sign out','logout'):Object.entries(actors).map(([key,actor])=>btn(actor.name,'switch-role','','secondary',key)).join('')+btn('Reset demo','reset')}</div>`)+
    card('Appearance and notifications','',`<div class="padded buttons">${btn(ui.dark?'Use light theme':'Use dark theme','theme',ui.dark?'sun':'moon')} ${btn(ui.reminders?'Mute notification badge':'Show notification badge','reminders','bell')}</div>`,'','spaced');
}
export function landing() {
  return `<div class="landing">
    <header class="landing-nav"><a class="brand" href="/welcome"><img src="/mark.svg" width="36" height="36" alt=""><strong>BenchFlow</strong></a><div>${btn('Sign in','signin','','secondary')}${btn('Open demo','start-demo','','primary')}</div></header>
    <main id="main"><section class="landing-hero"><canvas id="helix" aria-hidden="true"></canvas><div><p class="hero-label">RESEARCH WORKSPACE FOR STUDENT LABS</p><h1>From hypothesis<br>to discovery.</h1><p>Give student researchers and mentors one place to plan projects, coordinate lab time, and review the work.</p><div class="buttons">${btn('Explore the demo','start-demo','flask','primary')}${btn('Create an account','signup','','hero-btn')}</div></div></section>
    <section class="landing-features">${[['flask','Coordinate projects','Turn mentor-reviewed milestones into a shared schedule.'],['shield','Find safety documents','Track the manufacturer SDS for the exact products in a project.'],['file','Support student writers','Build research plans and reports with structured outlines and mentor feedback.']].map(([i,t,d])=>`<article class="card"><span class="tile teal">${icon(i,22)}</span><h2>${t}</h2><p>${d}</p></article>`).join('')}</section>
    <footer>BenchFlow supports high school, undergraduate, and academic labs alongside their physical lab notebooks.</footer></main>
  </div>`;
}
