import {store} from './store.mjs';
import {actors} from './demo.mjs';
import {activeCultureTasks,canDeletePaper,competitionKind,cultureEndLabel,cultureIsActive,day,pretty,slug,reportOutline,extractMilestones,isHttps,isStemWizardPortal,nextTask,overlap,briefing,cultureDay,cultureDayLabel,isCalendarDate,reviewLocalTime,workspaceHome} from './model.mjs';
import {esc,btn,pill,tag,list,row,empty,taskRows,materialProject,projectReviewLibrary} from './views.mjs';
import {labMaterials,sdsCatalog,canUseCatalogSds,reviewMaterials} from './lab-reference.mjs';
import {downloadWord,downloadCsv} from './export.mjs';
import {paperCitation} from './papers.mjs';

const required='required';
const projectLabel=(data,id)=>data.projects.find(p=>p.id===id)?.title || 'Project';
const value=(v,length=180)=>String(v??'').trim().slice(0,length);
const input=(label,name,type='text',v='',attrs=required)=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(v)}" ${attrs}></label>`;
const textarea=(label,name,v='',attrs=required)=>`<label>${esc(label)}<textarea name="${name}" ${attrs}>${esc(v)}</textarea></label>`;
const select=(label,name,options,selected='')=>`<label>${esc(label)}<select name="${name}" required>${options.map(x=>{const [key,title]=Array.isArray(x)?x:[x,x];return `<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(title)}</option>`;}).join('')}</select></label>`;
const form=(kind,fields,submit,id='')=>`<form class="form-grid" data-form="${kind}" data-id="${esc(id)}">${fields}<p class="form-error" role="alert"></p>${typeof submit==='string'?`<button class="btn primary">${esc(submit)}</button>`:submit.html}</form>`;
const paired=(left,right)=>`<div class="field-row">${left}${right}</div>`;
const buttons=content=>`<div class="buttons">${content}</div>`;
const fileInput=(label,accept)=>input(label,'file','file','',`accept="${accept}"`);
const external=(label,url)=>isHttps(url)?`<a class="btn secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';

const cultureStudents = (roster,projectId) =>
  roster.filter(student=>student.projectId===projectId);

function cultureOptions(students,selected) {
  return students.map(student=>`<option value="${esc(student.studentId)}" ${student.studentId===selected?'selected':''}>${esc(student.name)}</option>`).join('');
}

function cultureOwnerField(roster,projectId,{selected='',required=false}={}) {
  const students=cultureStudents(roster,projectId);
  return `<label>Responsible student<select name="ownerUserId" aria-describedby="culture-owner-help" ${required?'required':''}>
    <option value="">${required?'Choose a student':'Keep current assignment'}</option>
    ${cultureOptions(students,selected)}
  </select><small class="muted" id="culture-owner-help" aria-live="polite">${students.length?'':'No students are assigned to this project.'}</small></label>`;
}

export function createActions(ctx){
  const {ui,dialog,close,toast,navigate,refresh,refreshReviews,isReviewer}=ctx;
  const data=()=>ctx.data;
  const rosterByForm=new WeakMap();
  const bindCultureRoster=(roster,watchProject)=>{
    const current=document.querySelector('#modal form');
    if(!current)return;
    rosterByForm.set(current,roster);
    if(!watchProject)return;
    const project=current.elements.namedItem('projectId'), owner=current.elements.namedItem('ownerUserId');
    const note=current.querySelector('#culture-owner-help');
    project?.addEventListener('change',()=>{
      const students=cultureStudents(roster,project.value);
      owner.innerHTML='<option value="">Choose a student</option>'+cultureOptions(students,'');
      note.textContent=students.length?'':'No students are assigned to this project.';
    });
  };
  const selectedCultureOwner=(form,projectId,studentId)=>{
    const chosen=cultureStudents(rosterByForm.get(form)||[],projectId).find(student=>student.studentId===studentId);
    if(!chosen)throw new Error('Choose a student assigned to this project.');
    return {owner:chosen.name,ownerUserId:chosen.studentId};
  };
  const find=(kind,id)=>{
    const item=data()[kind].find(x=>x.id===id);
    if(!item)throw new Error('This record is no longer available.');
    return item;
  };
  const picker=(selected='')=>{
    const projects=data().projects;
    if(ui.role==='student'&&projects.length===1)return `<input type="hidden" name="projectId" value="${esc(projects[0].id)}">`;
    return select('Project','projectId',projects.map(p=>[p.id,p.title]),selected);
  };
  const ensureCanCreateProject=()=>{
    if(ui.role==='student'&&data().projects.length)throw new Error('Your project is already set up. Open My Project to continue.');
  };
  const withProject=func=>{
    if(!data().projects.length){dialog('Choose a project','<p>Create a project to continue.</p>'+btn('New project','new-project','plus','primary'));return;}
    return func();
  };
  const put=async(kind,record,message,done=true)=>{
    await store.put(kind,record);
    await refresh();
    if(done)close();
    toast(message);
  };
  const auth=mode=>dialog(mode==='signup'?'Create your BenchFlow account':'Sign in to BenchFlow',store.configured
    ? form('auth',input('Email address','email','email','','required maxlength="200" autocomplete="email"')+input('Password','password','password','',`required minlength="8" autocomplete="${mode==='signup'?'new-password':'current-password'}"`),mode==='signup'?'Create account':'Sign in').replace('data-form="auth"',`data-form="auth" data-mode="${mode}"`)
    : '<p>Live accounts are available when this deployment is connected to Supabase.</p>'+btn('Open fictional demo','start-demo','flask','primary'));
  const approvalActions=()=>({html:buttons('<button class="btn primary" name="decision" value="Approved">Approve</button><button class="btn secondary" name="decision" value="Changes requested">Request changes</button>')});
  const comments=(projectId,targetId)=>{
    const scoped=data().comments.filter(c=>c.targetId===targetId);
    return `<div><h3>Comments</h3>${scoped.length?list(scoped.map(c=>row('message','blue',c.title,c.author+' · '+pretty(c.date))).join('')):'<p>No comments yet.</p>'}</div>`+
      form('comment',textarea('Add a comment','comment','','required maxlength="2000"')+`<input type="hidden" name="projectId" value="${esc(projectId)}">`,'Post comment',targetId);
  };
  const readingNotes=(item,kind,justSaved)=>{
    const notes=data().comments.filter(note=>note.projectId===item.projectId&&note.targetId===item.id);
    if(justSaved&&!notes.some(note=>note.id===justSaved.id))notes.push(justSaved);
    return `<h3>Notes</h3>${item.notes?`<p class="project-reading-note">${esc(item.notes)}</p>`:''}
      ${notes.length?list(notes.map(note=>row('message','violet',note.title,[note.author,pretty(note.date)].filter(Boolean).join(' · '))).join('')):''}`+
      form('reading-note',textarea('Add a note','note','','required maxlength="2000"')+
        `<input type="hidden" name="kind" value="${kind}">`,'Save note',item.id);
  };
  const showReading=(item,kind,justSaved)=>{
    const attachment=item.attachment?btn('Download PDF','download-attachment','file','secondary',kind+'/'+item.id):'';
    const remove=canDeletePaper(item,kind,ui.actor,ui.live)?btn('Delete paper','confirm-delete-paper','','danger',kind+'/'+item.id):'';
    const edit=canEditPaper(item,kind)?btn('Edit paper','edit-paper','','secondary',kind+'/'+item.id):'';
    const pubmed=isHttps(item.url)&&new URL(item.url).hostname==='pubmed.ncbi.nlm.nih.gov';
    dialog(item.title,`<p>${esc(item.citation||[item.author,item.date?pretty(item.date):''].filter(Boolean).join(' · '))}</p>`+
      buttons(external(pubmed?'Open in PubMed':'Open article',item.url)+
        external('Open publisher page',item.publisherUrl)+attachment+edit+remove)+readingNotes(item,kind,justSaved));
  };
  const canEditPaper=(paper,kind)=>canDeletePaper(paper,kind,ui.actor,ui.live)&&
    (kind==='literature'||isReviewer());
  const editablePaper=(kind,id)=>{
    if(!['literature','review_readings'].includes(kind))throw new Error('Paper unavailable.');
    const paper=find(kind,id);
    if(!canEditPaper(paper,kind))throw new Error('Only the person who added this paper or a mentor can edit it.');
    return paper;
  };
  const deletablePaper=(kind,id)=>{
    if(!['literature','review_readings'].includes(kind))throw new Error('Paper unavailable.');
    const paper=find(kind,id);
    if(!canDeletePaper(paper,kind,ui.actor,ui.live))throw new Error('Only the person who added this paper or a mentor can delete it.');
    return paper;
  };
  const saveLibraryPaper=async({projectId,title,url='',publisherUrl='',source='',citation='',notes='',file})=>{
    find('projects',projectId);
    if(!title||(!url&&!file))throw new Error('Enter a title and add an article link or PDF.');
    if(url&&(!isHttps(url)||/\s/.test(url)))throw new Error('Enter a valid HTTPS article link.');
    if(url&&data().literature.some(item=>item.projectId===projectId&&item.url===url))throw new Error('This paper is already in the project library.');
    if(file&&new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw new Error('Choose a PDF document.');
    const attachment=file?await store.attachment(new File([file],file.name,{type:'application/pdf'}),projectId,true):undefined;
    const paper={id:slug(),projectId,title,url,publisherUrl,source,citation,notes,attachment,createdBy:ui.actor.id};
    try {
      await store.put('literature',paper);
    } catch(error) {
      if(attachment)await store.discardReadingAttachment(attachment).catch(()=>{});
      throw error;
    }
    await refresh();
    showReading(paper,'literature');
    toast('Paper added to the project library.');
  };
  const readiness=project=>{
    const p=project.id;
    const sds=data().sds.filter(h=>h.projectId===p);
    const checklist=[
      ['Research plan approved',data().documents.some(d=>d.projectId===p&&d.kind==='Plan'&&d.status==='Approved')],
      ['Protocol approved',data().protocols.some(r=>r.projectId===p&&r.status==='Approved')],
      ['Recorded SDS verified',sds.length>0&&sds.every(h=>h.status==='Verified')],
      ['Equipment booked',data().reservations.some(r=>r.projectId===p&&r.date>=day())]
    ];
    return `<fieldset><legend>Readiness records</legend><ul class="readiness">${checklist.map(([label,ready])=>`<li>${esc(label)} ${pill(ready?'On file':'Needs confirmation',ready?'teal':'amber')}</li>`).join('')}</ul><p>Confirm materials, training, supervision, and authorization with your mentor.</p></fieldset>`;
  };
  const openSds=(materialId='',entry=null)=>withProject(()=>{
    const item=labMaterials.find(material=>material.id===materialId);
    const project=item?materialProject(data(),ui):'';
    const stock=item&&data().material_labels.find(row=>row.materialId===materialId&&row.projectId===project);
    const label=entry?'Add catalog SDS':'Add Safety Data Sheet';
    const instructions=entry?'Check the catalog reference against the exact bottle. Edit any detail that differs and submit for mentor verification.'
      :'Provide a supplier URL or upload the official PDF. Match it to the exact product in use.';
    dialog(label,`<p>${instructions}</p>`+
      form('sds',picker(project)+input('Chemical name','title','text',item?.title,'required maxlength="140"')+
        paired(input('Manufacturer','manufacturer','text',entry?.manufacturer||stock?.manufacturer,'required maxlength="140"'),
          input('Product number','product','text',entry?.product.includes(' / ')?'':entry?.product||stock?.product,'required maxlength="70"'))+
        paired(input('CAS number','cas','text',entry?.cas,'maxlength="30"'),
          input('Concentration or formulation','formulation','text',entry?.formulation||stock?.formulation,'required maxlength="130"'))+
        input('Official SDS URL','url','url',entry?.url,'maxlength="2000"')+input('SDS revision date','revision','date',entry?.revision,'')+
        fileInput('Official SDS PDF','.pdf'),'Save for verification',materialId));
  });
  const getReviewSlot=id=>{
    const slot=ui.reviewSlots?.find(record=>record.id===id);
    if(!slot)throw new Error('Refresh the review sessions and try again.');
    return slot;
  };
  const changeReview=async(action,values,message)=>{
    try {
      await store.changeReviewSession(action,ui.actor,{...values,projectId:data().projects[0]?.id});
    } catch(error) {
      await refreshReviews();
      throw error;
    }
    close();
    toast(message);
    await refreshReviews();
  };
  const confirmReview=(title,action,id,label)=>{
    const slot=getReviewSlot(id);
    dialog(title,`<p>${esc(pretty(slot.date,{weekday:'long',month:'long',day:'numeric'}))} · ${esc(slot.time.slice(0,5))} Pacific</p>`+
      form(action,'',label,id));
  };
  async function recordOrderRequest(projectId,item){
    const title=value(item,300);
    if(!title)throw new Error('Enter the item or supplies you need.');
    if(!data().projects.some(project=>project.id===projectId))throw new Error('Choose a project for this request.');
    const request={id:slug(),projectId,title,requester:ui.actor.name,date:day(),status:'Requested'};
    await store.put('order_requests',request);
    return request;
  }
  const showCulture=s=>{
    const {id}=s, d=data();
    const active=cultureIsActive(s);
    const identifier=ui.role==='student'?ui.actor.name:s.owner||'Unassigned';
    dialog(s.title,`<p>Identifier · ${esc(identifier)}</p><p>${esc(projectLabel(d,s.projectId))} · ${esc(active?cultureDayLabel(s.cultureStart):cultureEndLabel(s))}</p>
      ${active?`
      ${btn(isReviewer()||s.cultureStart?'Edit culture tracking':'Set Day 0','culture-start','calendar','secondary',s.id)}
      ${isReviewer()&&cultureDay(s.cultureStart)!==null?btn('Set addition','culture-addition','','secondary',s.id):''}
      ${btn('End culture','end-culture','','secondary',s.id)}`:''}
      <h3>Related tasks</h3>${taskRows(d.tasks.filter(t=>t.sampleId===id),d)}`);
  };
  const actions={
    'new-order-request':(item='')=>withProject(()=>{
      dialog('Record an order request',form('order-request',picker(data().projects[0].id)+
        textarea('Item and quantity','item',item,'required maxlength="300"'),'Save request'));
    }),
    'new-review':()=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const today=reviewLocalTime().slice(0,10);
      dialog('Open a review day',form('publish-review',
        input('Date','date','date',ui.reviewDate<today?today:ui.reviewDate,`required min="${today}"`)+
        input('Start time (Pacific)','time','time','15:30'),'Publish slot'));
    },
    'book-review':id=>confirmReview('Book this review session?','book-review',id,'Confirm booking'),
    'cancel-review':id=>confirmReview('Cancel your group’s booking?','cancel-review',id,'Cancel booking'),
    'remove-review':id=>confirmReview('Remove this open slot?','remove-review',id,'Remove slot'),
    signin:()=>auth('signin'),signup:()=>auth('signup'),
    logout:async()=>{ctx.disconnect();await store.logout();ui.chat=[];ui.assistantDraft='';navigate(workspaceHome(actors[ui.demoActorKey]?.role||'student'));await refresh();},
    workspace:()=>dialog('Switch workspace',ui.live
      ? list(store.labs.map(x=>row('building','teal',x.laboratories.name,x.role,btn('Open','switch-lab','','secondary',x.lab_id))).join(''))+buttons(btn('Sign out','logout'))
      : '<p>Meridian Research Lab is a fictional workspace. Pick a demo account to explore its permissions.</p>'+
        list(Object.entries(actors).map(([key,a])=>row('users','teal',a.name,a.label,btn('Switch','switch-role','','secondary',key))).join(''))+
        buttons(btn('Sign in to a lab','signin')+btn('View public site','landing'))),
    landing:()=>{location.href='/welcome';},
    'reset':()=>dialog('Reset the demo?','<p>This removes changes and attachments saved to the demo in this browser.</p>'+btn('Reset demo workspace','confirm-reset','','primary')),
    'confirm-reset':()=>{
      Object.keys(localStorage).filter(key=>key.startsWith('benchflow.demo')||key.startsWith('benchflow.file.')).forEach(key=>localStorage.removeItem(key));
      location.href='/';
    },
    search:()=>dialog('Search workspace',form('search',input('Search projects, tasks, protocols, or SDS','query','search','','required maxlength="100"'),'Search')+'<div id="search-results"></div>'),
    notifications:()=>{
      const d=data(), overdue=activeCultureTasks(d).filter(t=>!t.done&&t.date<day()), submitted=d.protocols.filter(p=>p.status==='Submitted');
      dialog('Notifications',`<p>${ui.reminders?'Upcoming and overdue items in this workspace.':'The notification badge is muted.'}</p>`+
        (overdue.length||submitted.length||d.feedback.length?list([
          ...overdue.map(t=>row('alert','rose',t.title,'Overdue · '+pretty(t.date),btn('Open','task','','secondary',t.id))),
          ...submitted.map(p=>row('file','violet',p.title,'Awaiting protocol review',btn('Open','protocol','','secondary',p.id))),
          ...d.feedback.slice(-2).map(f=>row('message','teal',f.title,f.author))
        ].join('')):empty('Nothing new','Workspace alerts will appear here.')));
    },
    briefing:()=>{
      const d=data(), b=briefing(d.projects,activeCultureTasks(d),d.reservations);
      dialog('Daily research briefing',`<p>Workspace snapshot for ${pretty(day(),{weekday:'long',month:'long',day:'numeric'})}.</p><h3>Today</h3>${taskRows(b.today,d)}<h3>Overdue</h3>${taskRows(b.late,d)}<h3>Next reservation</h3><p>${b.reservations[0]?esc(b.reservations[0].equipment+' · '+pretty(b.reservations[0].date)+' at '+b.reservations[0].start):'No reservations.'}</p>${buttons(btn('Ask BenchFlow','assistant','spark','primary')+(ui.ai&&d.projects.length?btn('Generate project briefing','ai-briefing','spark'):''))}`);
    },
    'ai-briefing':()=>withProject(()=>dialog('Generate project briefing',form('ai-briefing',picker(),'Generate briefing'))),
    'new-project':()=>{ensureCanCreateProject();dialog('New research project',form('project',input('Project title','title','text','','required maxlength="120"')+input('Research area','label','text','','maxlength="80" placeholder="e.g. Biotechnology"')+textarea('Description','description','','maxlength="1200"')+select('Status','status',['Active','Planning','Completed'],'Active'),'Create project'));},
    project:id=>{
      const p=find('projects',id), d=data();
      dialog(p.title,`<p>${esc(p.description||'No description yet.')}</p>${buttons(tag(p.status)+btn('Add task','new-task','plus','secondary',id)+btn('Upload protocol','new-protocol','upload','secondary',id))}
        ${projectReviewLibrary(d,id,isReviewer())}${readiness(p)}<h3>Project tasks</h3>${taskRows(d.tasks.filter(t=>t.projectId===id),d)}${comments(id,id)}`);
    },
    'share-project-reading':id=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const project=find('projects',id);
      dialog('Share article or note',`<p>${esc(project.title)}</p>`+
        form('project-reading',input('Title','title','text','','required maxlength="180"')+
          input('Article link (optional)','url','url','','maxlength="2000"')+
          textarea('Note to students','notes','','maxlength="5000"'),'Share with project',id));
    },
    'project-reading':id=>{
      showReading(find('review_readings',id),'review_readings');
    },
    'new-task':id=>withProject(()=>dialog('Add task',form('task',picker(id)+input('Task title','title','text','','required maxlength="180"')+
      paired(input('Date','date','date',ui.selected),input('Time','time','time','',''))+select('Category','type',['Review','Preparation','Safety','Experiment','Cell culture'])+
      textarea('Coordination notes','notes','','maxlength="2000"'),'Add task'))),
    task:id=>{
      const t=find('tasks',id), d=data(), blocking=nextTask(d.tasks,t);
      const affected=d.tasks.filter(dependent=>!dependent.done&&dependent.dependsOn===t.id);
      const request=d.handoffs.find(h=>h.taskId===id && h.status==='Open');
      dialog(t.title,`<p>${esc(projectLabel(d,t.projectId))} · ${pretty(t.date)}${t.time?' · '+esc(t.time):''}</p>
        ${t.notes?`<p>${esc(t.notes)}</p>`:''}${t.source?`<p>Source record · ${esc(t.source)}</p>`:''}
        ${blocking?`<p class="form-error">Waiting for ${esc(blocking.title)}.</p>`:''}
        ${affected.length&&!t.done?`<p>Dependent tasks · ${esc(affected.map(x=>x.title).join(', '))}</p>`:''}
        ${buttons(btn(t.done?'Reopen':'Mark complete','toggle-task','check','primary',id)+(!t.done&&!request?btn('Request assistance','new-handoff','users','secondary',id):''))}
        ${request?'<p>Assistance requested. A mentor can record the follow-up in the Mentor Portal.</p>':''}
        ${comments(t.projectId,id)}`);
    },
    'toggle-task':async id=>{
      const t=find('tasks',id), d=data(), blocking=nextTask(d.tasks,t);
      if(!t.done&&blocking)throw new Error('Complete the prerequisite first: '+blocking.title);
      if(t.done&&d.tasks.some(dep=>dep.dependsOn===id&&dep.done))throw new Error('Reopen dependent tasks before reopening this prerequisite.');
      const updated={...t,done:!t.done,completedAt:t.done?null:new Date().toISOString(),completedBy:t.done?null:ui.actor.name};
      if(store.live)await store.setTaskStatus(t.id,!t.done);
      else await store.put('tasks',updated);
      await refresh();close();toast(t.done?'Task reopened.':'Task completed.');
    },
    'new-protocol':id=>withProject(()=>dialog('Submit a protocol',`<p>Attach the original source for your mentor. Add coordination milestones with explicit days, such as “Day 1: Review the materials checklist”.</p>`+
      form('protocol',picker(id)+input('Protocol title','title','text','','required maxlength="120"')+input('Start date','start','date',day(0))+
      fileInput('Original source (optional)','.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp')+
      '<label class="checkbox-label"><input type="checkbox" name="sequence"> Require milestones to be completed in order</label>'+
      textarea('Coordination milestones','source','','required maxlength="12000" placeholder="Day 1: Confirm the materials list&#10;Day 2: Review archived sample labels"'),'Preview milestones'))),
    'download-attachment':async id=>{
      const [kind,key]=id.split('/');
      const record=find(kind,key);
      if(!record.attachment)throw new Error('No attachment is available.');
      await store.openAttachment(record.attachment);
    },
    protocol:id=>{
      const p=find('protocols',id);
      const approved=p.status==='Approved';
      dialog(p.title,`<p>${esc(projectLabel(data(),p.projectId))} · Starts ${pretty(p.start)}</p>${buttons(tag(p.status)+(p.attachment?btn('Download original','download-attachment','file','secondary','protocols/'+id):''))}
        <div><h3>Proposed schedule</h3><ol>${p.milestones.map(m=>`<li>Day ${m.offset+1} · ${esc(m.title)} <small>(source line ${m.line})</small></li>`).join('')}</ol></div>
        <details><summary>Submitted source text</summary><pre>${esc(p.source)}</pre></details>
        <p>${p.sequence?'Milestones must be completed in order.':'Milestones can be completed independently.'}</p>
        ${p.feedback?`<p>Mentor feedback · ${esc(p.feedback)}</p>`:''}
        ${approved?'<p>Calendar tasks have been published.</p>':''}
        ${isReviewer()&&p.status==='Submitted'?form('review-protocol',textarea('Review feedback','feedback','','maxlength="2000"'),approvalActions(),id):''}`);
    },
    'new-document':()=>withProject(()=>dialog('New research document',form('new-document',picker()+input('Title','title','text','','required maxlength="160"')+select('Document type','kind',['Plan','Report']),'Create draft'))),
    document:id=>{
      const d=find('documents',id);
      const writable=d.status==='Draft'||d.status==='Changes requested';
      const coach=buttons(btn('Review outline','coach','spark','secondary',id)+btn('Export to Word','word','file','secondary',id)+btn('Print or save PDF','print-document','','secondary',id));
      const fields=reportOutline(d.kind).map((key,i)=>textarea(key,'section'+i,d.sections[key]||'',`maxlength="12000" ${writable?'':'readonly'}`)).join('');
      const revisions=d.revisions?.length?`<details><summary>Revision history (${d.revisions.length})</summary>${d.revisions.map((revision,index)=>btn(new Date(revision.at).toLocaleString(),'revision','','text',d.id+'/'+index)).join('')}</details>`:'';
      dialog(d.title,`${buttons(tag(d.status)+(d.attachment?btn('Download supporting file','download-attachment','file','secondary','documents/'+id):''))}${coach}${revisions}
        ${d.feedback?`<p>Mentor feedback · ${esc(d.feedback)}</p>`:''}
        ${writable?form('save-document',fields+fileInput('Supporting file (optional)','.pdf,.docx,.txt,.csv,.xls,.xlsx,.png,.jpg,.jpeg,.webp'),{html:buttons('<button class="btn secondary" value="Draft">Save draft</button><button class="btn primary" value="Submitted">Submit for mentor review</button>')},id):`<div class="form-grid">${fields}</div>`}
        ${isReviewer()&&d.status==='Submitted'?form('review-document',textarea('Review feedback','feedback','','maxlength="2000"'),approvalActions(),id):''}
        ${comments(d.projectId,id)}`);
    },
    revision:key=>{
      const [id,index]=key.split('/'), d=find('documents',id), rev=d.revisions?.[index];
      if(!rev)throw new Error('Revision unavailable.');
      dialog('Revision · '+new Date(rev.at).toLocaleString(),Object.entries(rev.sections).map(([heading,body])=>`<div><h3>${esc(heading)}</h3><p>${esc(body)}</p></div>`).join('')+btn('Back to document','document','','secondary',id));
    },
    coach:async id=>{
      const d=find('documents',id);
      const missing=reportOutline(d.kind).filter(section=>!d.sections[section]);
      const prompts=d.kind==='Plan'?'What is the comparison group? What outcome would change your conclusion?':'Which result supports your hypothesis most directly? Which limitation most affects your conclusion?';
      dialog('Writing coach',`<p>${missing.length?'Sections to develop · '+esc(missing.join(', '))+'.':'All outline sections have text.'}</p><p>${esc(prompts)}</p>${ui.ai?btn('Get AI coaching','model-coach','spark','primary',d.projectId):''}`);
    },
    'model-coach':async projectId=>{
      dialog('AI writing coach','<p>Reviewing the project’s outline and approval status…</p>');
      let response;
      try {response=await store.coach(projectId,'writing');}
      catch(error){if(modalIs('AI writing coach'))dialog('AI writing coach',`<p>${esc(error.message)}</p>`+btn('Open source project','project','','text',projectId));return;}
      if(modalIs('AI writing coach'))dialog('AI writing coach',`<p>${esc(response.answer)}</p>`+btn('Open source project','project','','text',projectId));
    },
    word:id=>{
      const d=find('documents',id);
      downloadWord(d.title,reportOutline(d.kind).map(s=>[s,d.sections[s]||'']));
    },
    'print-document':id=>{
      const d=find('documents',id);
      printPage(d.title,reportOutline(d.kind).map(s=>`<h2>${esc(s)}</h2><p>${esc(d.sections[s]||'')}</p>`).join(''));
    },
    'new-sds':()=>openSds(),
    'catalog-sds':id=>{
      const entry=sdsCatalog.find(item=>item.id===id);
      if(!canUseCatalogSds(entry))throw new Error('Use the supplier lookup to find the exact SDS first.');
      openSds(entry.materialId||id,entry);
    },
    'material-sds':id=>openSds(id),
    'material-catalog':id=>{
      ui.catalogQuery=labMaterials.find(item=>item.id===id)?.title || '';ui.catalogProtocol='';
      ui.safetyTab='catalog';close();ctx.render();
    },
    'review-material':id=>withProject(()=>{
      const item=labMaterials.find(material=>material.id===id);
      if(!item)throw new Error('Material unavailable.');
      const project=materialProject(data(),ui);
      const label=data().material_labels.find(row=>row.materialId===id&&row.projectId===project);
      const catalog=sdsCatalog.find(row=>(row.materialId||row.id)===id);
      dialog(item.title,
        `<p>${esc(projectLabel(data(),project))} · ${item.source||(item.page?'Report p. '+item.page:'Historical run log')}</p>${item.note?`<p>${esc(item.note)}</p>`:''}`+
        buttons((catalog?btn('View catalog entry','material-catalog','book','secondary',id):'')+btn('Add SDS to project','material-sds','plus','secondary',id))+
        form('material-label',input('Manufacturer on label','manufacturer','text',label?.manufacturer,'required maxlength="140"')+
          input('Product number on label','product','text',label?.product,'required maxlength="70"')+
          input('Formulation or concentration','formulation','text',label?.formulation,'required maxlength="130"')+
          textarea('Notes','notes',label?.notes,'maxlength="1500"'),'Save stock label',id));
    }),
    'material-documents':id=>{
      const item=labMaterials.find(material=>material.id===id);
      if(!item)throw new Error('Material unavailable.');
      const project=materialProject(data(),ui);
      const docs=data().sds.filter(record=>record.projectId===project&&record.materialId===id);
      dialog(item.title,list(docs.map(doc=>row('shield','teal',doc.title,doc.manufacturer+' · '+doc.product,tag(doc.status)+btn('Open','sds','','secondary',doc.id))).join('')));
    },
    'export-materials':()=>withProject(()=>{
      const project=materialProject(data(),ui);
      const items=reviewMaterials(project,data().material_labels,data().sds);
      const entries=items.flatMap(item=>{
        const docs=item.records.length?item.records:[null];
        return docs.map(doc=>[item.title,item.group,item.source||(item.page?'Report p. '+item.page:'Historical run log'),item.status,item.label?.manufacturer,item.label?.product,item.label?.formulation,
          item.label?.notes,doc?.manufacturer,doc?.product,doc?.formulation,doc?.status,doc?.url,doc?.revision]);
      });
      downloadCsv('BenchFlow-materials-tracker.csv',[
        ['Material','Group','Source','Tracker status','Stock manufacturer','Stock product','Stock formulation','Stock notes',
          'SDS manufacturer','SDS product','SDS formulation','SDS status','SDS URL','SDS revision'],...entries
      ]);
    }),
    sds:id=>{
      const s=find('sds',id);
      dialog(s.title,`<p>${esc(s.manufacturer)} · Product ${esc(s.product)} · CAS ${esc(s.cas || 'not recorded')}</p><p>Formulation · ${esc(s.formulation)}<br>Revision · ${s.revision?pretty(s.revision,{month:'short',day:'numeric',year:'numeric'}):'Not recorded'}</p>
        ${buttons(tag(s.status)+external('Open manufacturer SDS',s.url)+(s.attachment?btn('Download official PDF','download-attachment','file','secondary','sds/'+id):''))}
        ${s.verifiedBy?`<p>Reviewed by ${esc(s.verifiedBy)}.</p>`:''}
        ${isReviewer()&&s.status!=='Verified'?form('verify-sds',input('Revision on the official document','revision','date',s.revision||'')+'<p>Verify that the SDS matches the manufacturer, product number, and formulation.</p>','Verify SDS',id):''}
        <p>Use the official SDS and your institution’s safety procedures.</p>`);
    },
    'print-sds':()=>printPage('Project SDS index',data().sds.map(s=>`<h2>${esc(s.title)}</h2><p>${esc(s.manufacturer+' · '+s.product+' · '+s.formulation+' · '+s.status)}${s.revision?' · '+esc(s.revision):''}</p><p>${isHttps(s.url)?esc(s.url):s.attachment?'Official file stored in BenchFlow':'Official source pending'}</p>`).join('')),
    reserve:()=>withProject(()=>dialog('Reserve shared equipment',form('reserve',picker()+select('Equipment','equipment',['Microplate reader','Shared imaging station','Rotary evaporator','Shared workstation'])+input('Date','date','date',ui.selected)+paired(input('Start time','start','time','10:00'),input('End time','end','time','11:00')),'Reserve equipment'))),
    'new-sample':()=>withProject(async()=>{
      const projectId=data().projects[0].id;
      const reviewer=isReviewer();
      const roster=reviewer?await store.cultureRoster():[];
      const existing=data().samples.filter(cultureIsActive);
      const choices=existing.length?`<h3>Open an existing culture</h3>${buttons(existing.map(culture=>
        btn(reviewer&&culture.owner?`${culture.title} · ${culture.owner}`:culture.title,'sample','','secondary',culture.id)).join(''))}`:'';
      dialog('Add culture',form('sample',picker(projectId)+
        input('Cell culture name','title','text','','required maxlength="120"')+
        (reviewer?cultureOwnerField(roster,projectId,{required:true}):''),'Save culture')+choices);
      if(reviewer)bindCultureRoster(roster,true);
    }),
    sample:id=>showCulture(find('samples',id)),
    'end-culture':id=>{
      const culture=find('samples',id);
      if(!cultureIsActive(culture))return actions.sample(id);
      dialog('End culture?',`<p>${esc(culture.title)} will move to Ended cultures and its reminders will stop.</p>`+
        form('end-culture','','End culture',id));
    },
    'culture-addition':id=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const sample=find('samples',id);
      if(!cultureIsActive(sample))throw new Error('This culture has ended.');
      const elapsed=cultureDay(sample.cultureStart);
      if(elapsed===null)throw new Error('Set Day 0 before entering today’s addition.');
      dialog('Set culture addition',`<p>${esc(sample.title)} · Day ${elapsed}</p>`+
        form('culture-addition',input('Culture day','offset','number',elapsed,'required min="0" step="1"')+
          input('Addition','addition','text',sample.cultureAdditions?.[elapsed]||'','maxlength="180"')+
          `<input type="hidden" name="start" value="${esc(sample.cultureStart)}">`,
          'Save addition',id));
      const formElement=document.querySelector('#modal form');
      const offset=formElement?.elements.namedItem('offset');
      const addition=formElement?.elements.namedItem('addition');
      offset?.addEventListener('input',()=>{
        addition.value=sample.cultureAdditions?.[offset.valueAsNumber]||'';
      });
    },
    'culture-start':async id=>{
      const sample=find('samples',id);
      if(!cultureIsActive(sample))throw new Error('This culture has ended.');
      const reviewer=isReviewer();
      const roster=reviewer?await store.cultureRoster():[];
      const plans=data().protocols.filter(plan=>plan.projectId===sample.projectId&&plan.status==='Approved');
      const planField=plans.length?`<label>Approved plan for this culture (optional)<select name="protocolId">
        <option value="">Select a plan</option>${plans.map(plan=>`<option value="${esc(plan.id)}"${plan.id===sample.cultureProtocolId?' selected':''}>${esc(plan.title)}</option>`).join('')}
      </select></label>`:'';
      dialog('Culture tracking',`<p>${esc(sample.title)}</p>`+
        form('culture-start',input(reviewer?'Day 0 date (optional)':'Day 0 date','cultureStart','date',sample.cultureStart||'',reviewer?'':'required')+planField+
          (reviewer?cultureOwnerField(roster,sample.projectId,{selected:sample.ownerUserId}):''),
          'Save culture tracking',id));
      if(reviewer)bindCultureRoster(roster,false);
    },
    'new-deadline':()=>withProject(()=>dialog('Add a deadline',form('deadline',picker()+input('Milestone','title','text','','required maxlength="120"')+input('Due date','date','date',day(1))+select('Category','kind',ui.role==='student'?['Competition','Mentor review','Lab milestone']:['Mentor review','Lab milestone']),'Add deadline'))),
    'set-competition':()=>{
      if(ui.role!=='student'||!data().projects.length)return;
      const event=data().competitionDate;
      dialog('Competition details',form('competition-date',
        input('Competition name','title','text',event?.title||'Science fair','required maxlength="120"')+
        input('Competition date','date','date',event?.date||'')+
        input('STEM Wizard fair link (optional)','portal','url',event?.portal||'','maxlength="500" placeholder="https://your-fair.stemwizard.com/"'),
        'Save competition'));
    },
    'new-announcement':()=>withProject(()=>dialog('Post an announcement',form('announcement',picker()+textarea('Message','title','','required maxlength="500"'),'Post announcement'))),
    'new-handoff':id=>dialog('Request assistance',form('handoff',textarea('What should your mentor know?','note','','required maxlength="1500"'),'Send request',id)),
    handoff:id=>{
      const h=find('handoffs',id);
      dialog(h.title,`<p>${esc(h.requester)} · ${pretty(h.date)} · ${esc(h.status)}</p><p>${esc(h.note)}</p>${h.response?`<p>${esc(h.response)}</p>`:''}${h.status==='Open'&&isReviewer()?form('resolve-handoff',textarea('Follow-up message','response','','required maxlength="1500"'),'Record follow-up',id):''}`);
    },
    'new-library-paper':id=>withProject(()=>{
      const project=data().projects.find(item=>item.id===id);
      const projectField=project?`<input type="hidden" name="projectId" value="${esc(project.id)}">`:picker(ui.litProject);
      dialog('Add paper',form('library-paper',projectField+
        input('Paper title (optional for PDFs)','title','text','','maxlength="180"')+
        input('Article link (optional)','url','url','','maxlength="2000"')+
        '<label class="paper-drop">Drop a PDF here or choose a file<input type="file" name="file" accept=".pdf,application/pdf"></label>'+
        textarea('Reading notes','notes','','maxlength="3000"'),'Save paper'));
    }),
    paper:id=>{
      const p=ui.papers[Number(id)];
      if(!p)throw new Error('Publication unavailable.');
      dialog(p.title,`<p>${esc(paperCitation(p))}</p>${buttons(external(p.source==='PubMed'?'Open in PubMed':'Open article',p.url)+external('Open publisher page',p.publisherUrl))}
        ${data().projects.length?form('save-paper',picker(ui.litProject||data().projects[0].id)+textarea('Reading notes','notes','','maxlength="3000"'),'Save to project',id):'<p>Create a project to save publications.</p>'}`);
    },
    'saved-paper':id=>{
      showReading(find('literature',id),'literature');
    },
    'edit-paper':key=>{
      const [kind,id]=key.split('/');
      const paper=editablePaper(kind,id);
      const optionalLink=kind==='literature'&&paper.attachment;
      const notesLimit=kind==='review_readings'?5000:3000;
      const titleLimit=kind==='review_readings'?180:1500;
      dialog('Edit paper',form('edit-paper',
        input('Title','title','text',paper.title,`required maxlength="${titleLimit}"`)+
        input(optionalLink?'Article link (optional)':'Article link','url','url',paper.url||'',
          `maxlength="2000" ${optionalLink?'':'required'}`)+
        textarea('Reading notes','notes',paper.notes||'',`maxlength="${notesLimit}"`)+
        `<input type="hidden" name="kind" value="${kind}">`,
        {html:buttons(`<button class="btn secondary" type="button" data-action="${kind==='literature'?'saved-paper':'project-reading'}" data-id="${esc(id)}">Cancel</button>`+
          '<button class="btn primary">Save changes</button>')},id));
    },
    'confirm-delete-paper':key=>{
      const [kind,id]=key.split('/');
      const paper=deletablePaper(kind,id);
      dialog('Delete paper?',`<p>“${esc(paper.title)}” and its notes will be removed from this project’s library.</p>`+
        form('delete-paper',`<input type="hidden" name="kind" value="${kind}">`,
          {html:buttons(`<button class="btn secondary" type="button" data-action="${kind==='literature'?'saved-paper':'project-reading'}" data-id="${esc(id)}">Cancel</button>`+
            '<button class="btn danger">Delete paper</button>')},id));
    }
  };
  let protocolDraft;
  const forms={
    'edit-paper':async(v,f)=>{
      const paper=editablePaper(v.kind,f.dataset.id);
      const title=value(v.title,v.kind==='review_readings'?180:1500),url=value(v.url,2000);
      const notes=value(v.notes,v.kind==='review_readings'?5000:3000);
      if(!title)throw new Error('Enter a paper title.');
      if(!url&&(v.kind==='review_readings'||!paper.attachment))throw new Error('Enter an article link.');
      if(url&&(!isHttps(url)||/\s/.test(url)))throw new Error('Enter a valid HTTPS article link.');
      if(url&&v.kind==='literature'&&data().literature.some(item=>item.id!==paper.id&&item.projectId===paper.projectId&&item.url===url)) {
        throw new Error('This paper is already in the project library.');
      }
      const updated={...paper,title,url,notes,...(paper.publisherUrl&&url!==paper.url?{publisherUrl:''}:{})};
      await store.put(v.kind,updated,{updateOnly:true});
      await refresh();
      showReading(updated,v.kind);
      toast('Paper updated.');
    },
    'delete-paper':async(v,f)=>{
      const paper=deletablePaper(v.kind,f.dataset.id);
      const result=await store.deletePaper(paper.id,v.kind,ui.actor);
      close();
      toast(result.fileCleanupPending?'Paper deleted. PDF cleanup will retry when you open Literature.':'Paper deleted.');
      await refresh();
    },
    'competition-date':async values=>{
      if(ui.role!=='student'||!data().projects.length)throw new Error('Open your student project to set a competition date.');
      const title=value(values.title,120);
      const portal=String(values.portal||'').trim();
      if(!title||!isCalendarDate(values.date))throw new Error('Enter the competition name and date.');
      if(portal&&!isStemWizardPortal(portal))throw new Error('Enter your fair’s HTTPS STEM Wizard link.');
      const saved=data().competitionDate;
      await put('deadlines',{id:saved?.id||slug(),projectId:data().projects[0].id,title,
        date:values.date,portal,ownerUserId:ui.actor.id,kind:competitionKind},'Competition saved.');
    },
    'library-paper':async v=>{
      const file=v.file?.size?v.file:undefined;
      await saveLibraryPaper({projectId:v.projectId,title:value(v.title||file?.name?.replace(/\.pdf$/i,''),180),
        url:value(v.url,2000),notes:value(v.notes,3000),source:file?'PDF':'Article link',file});
    },
    'reading-note':async(v,f)=>{
      if(!['literature','review_readings'].includes(v.kind))throw new Error('Paper unavailable.');
      const item=find(v.kind,f.dataset.id);
      const title=value(v.note,2000);
      if(!title)throw new Error('Enter a note.');
      const note={id:slug(),projectId:item.projectId,targetId:item.id,title,author:ui.actor.name,date:day(),readingNote:true};
      await put('comments',note,'Note saved.',false);
      showReading(item,v.kind,note);
    },
    'project-reading':async(v,f)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const project=find('projects',f.dataset.id);
      const title=value(v.title),url=value(v.url,2000),notes=value(v.notes,5000);
      if(!title||(!url&&!notes))throw new Error('Enter a title and an article link or note.');
      if(url&&(!isHttps(url)||/\s/.test(url)))throw new Error('Enter a valid HTTPS article link.');
      await store.put('review_readings',{id:slug(),projectId:project.id,title,url,notes,author:ui.actor.name,date:day()});
      await refresh();
      actions.project(project.id);
      toast('Shared with the project.');
    },
    'order-request':async v=>{
      await recordOrderRequest(v.projectId,v.item);
      close();
      toast('Order request saved for mentor review.');
      navigate('order-requests');
      await refresh();
    },
    'review-order':async(_,form)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const request=find('order_requests',form.dataset.id);
      await put('order_requests',{...request,status:'Reviewed'},'Request marked as reviewed.');
    },
    'publish-review':async values=>{
      if(!isCalendarDate(values.date)||!/^\d{2}:\d{2}$/.test(values.time))throw new Error('Enter a valid date and start time.');
      ui.reviewDate=values.date;
      await changeReview('publish',values,'Review slot opened.');
    },
    'book-review':(_,form)=>changeReview('book',{id:form.dataset.id},'Review session booked.'),
    'cancel-review':(_,form)=>changeReview('cancel',{id:form.dataset.id},'Booking cancelled. The slot is open again.'),
    'remove-review':(_,form)=>changeReview('remove',{id:form.dataset.id},'Open review slot removed.'),
    'ai-briefing':async v=>{
      const result=await store.coach(v.projectId,'briefing');
      dialog('AI project briefing',`<p>${esc(result.answer)}</p>`+btn('Open source project','project','','secondary',v.projectId));
    },
    project:async v=>{
      ensureCanCreateProject();
      const title=value(v.title,120);
      if(!title)throw new Error('Enter a project title.');
      const palette=['teal','violet','blue'];
      const p={id:slug(),title,label:value(v.label,80),description:value(v.description,1200),status:v.status,color:palette[data().projects.length%palette.length]};
      await put('projects',p,'Project created.');
      navigate('projects');
    },
    task:async v=>{
      if(!value(v.title))throw new Error('Enter a task title.');
      await put('tasks',{id:slug(),projectId:v.projectId,title:value(v.title),date:v.date,time:v.time,type:v.type,notes:value(v.notes,2000),done:false},'Task added.');
    },
    comment:async(v,f)=>{
      if(!value(v.comment))throw new Error('Enter a comment.');
      await put('comments',{id:slug(),projectId:v.projectId,targetId:f.dataset.id,title:value(v.comment,2000),author:ui.actor.name,date:day()},'Comment posted.');
    },
    protocol:async v=>{
      const title=value(v.title,120),source=value(v.source,12000),milestones=extractMilestones(source).sort((a,b)=>a.offset-b.offset||a.line-b.line);
      if(!title)throw new Error('Enter a protocol title.');
      if(!milestones.length)throw new Error('Add at least one explicit milestone using “Day 1: Confirm the materials checklist”.');
      const attachment=v.file?.size?v.file:null;
      protocolDraft={record:{id:slug(),projectId:v.projectId,title,status:'Submitted',source,start:v.start,milestones,sequence:v.sequence==='on',feedback:''},attachment};
      dialog('Review proposed milestones',`<p>Check the titles and day offsets. A mentor reviews this schedule before it becomes active. ${v.sequence==='on'?'Completing each milestone unlocks the next.':'Milestones can be completed independently.'}</p><ol>${milestones.map(x=>`<li>Day ${x.offset+1} · ${esc(x.title)} (line ${x.line})</li>`).join('')}</ol>
        ${buttons(btn('Edit submission','edit-protocol','file')+btn('Submit to mentor','submit-protocol','check','primary'))}`);
    },
    'review-protocol':async(v,f,submitter)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const decision=submitter?.value;
      if(!['Approved','Changes requested'].includes(decision))throw new Error('Choose a review decision.');
      const p=find('protocols',f.dataset.id);
      await store.approve(p,decision,value(v.feedback,2000));
      await refresh();close();toast(decision==='Approved'?'Protocol approved and calendar tasks published.':'Review returned to the student.');
    },
    'new-document':async v=>{
      if(!value(v.title))throw new Error('Enter a document title.');
      const id=slug();
      await put('documents',{id,projectId:v.projectId,title:value(v.title,160),kind:v.kind,status:'Draft',sections:{},revisions:[]},'Draft created.',false);
      actions.document(id);
    },
    'save-document':async(v,f,submitter)=>{
      const d=find('documents',f.dataset.id);
      if(!['Draft','Changes requested'].includes(d.status))throw new Error('This document is currently under review.');
      const sections=Object.fromEntries(reportOutline(d.kind).map((key,i)=>[key,value(v['section'+i],12000)]));
      if(submitter?.value==='Submitted'&&!Object.values(sections).some(Boolean))throw new Error('Add at least one section before submitting.');
      const attachment=v.file?.size?await store.attachment(v.file,d.projectId):d.attachment;
      const revisions=Object.values(d.sections).some(Boolean)?[...(d.revisions||[]),{at:d.updatedAt||new Date().toISOString(),sections:d.sections}].slice(-10):[];
      await put('documents',{...d,sections,revisions,status:submitter?.value||'Draft',updatedAt:new Date().toISOString(),attachment},submitter?.value==='Submitted'?'Sent for mentor review.':'Draft saved.');
    },
    'review-document':async(v,f,submitter)=>{
      const d=find('documents',f.dataset.id);
      if(!isReviewer()||d.status!=='Submitted')throw new Error('This document is not in your review queue.');
      if(!['Approved','Changes requested'].includes(submitter?.value))throw new Error('Choose a review decision.');
      await put('documents',{...d,status:submitter.value,feedback:value(v.feedback,2000)},'Review saved.');
    },
    'material-label':async(v,f)=>{
      const item=labMaterials.find(material=>material.id===f.dataset.id);
      if(!item)throw new Error('Material unavailable.');
      const projectId=materialProject(data(),ui);
      if(!projectId)throw new Error('Select a project first.');
      const previous=data().material_labels.find(row=>row.projectId===projectId&&row.materialId===item.id);
      const manufacturer=value(v.manufacturer,140), product=value(v.product,70), formulation=value(v.formulation,130);
      if(!manufacturer||!product||!formulation)throw new Error('Enter all stock label details.');
      await put('material_labels',{id:previous?.id||slug(),projectId,materialId:item.id,manufacturer,product,formulation,notes:value(v.notes,1500)},'Stock label saved.');
    },
    sds:async(v,f)=>{
      if(!value(v.title)||!value(v.manufacturer)||!value(v.product)||!value(v.formulation))throw new Error('Complete the chemical and product fields.');
      if(v.url&&!isHttps(v.url))throw new Error('Use an HTTPS supplier URL.');
      if(!v.url&&!v.file?.size)throw new Error('Provide the official source URL or upload its PDF.');
      if(v.file?.size && v.file.type!=='application/pdf')throw new Error('Choose a PDF for the SDS document.');
      const {file,...fields}=v;
      const materialId=labMaterials.some(item=>item.id===f.dataset.id)?f.dataset.id:undefined;
      if(materialId&&data().sds.some(item=>item.projectId===v.projectId&&item.materialId===materialId
        && ['manufacturer','product','formulation'].every(key=>value(item[key]).toLowerCase()===value(v[key]).toLowerCase()))) {
        throw new Error('This stock already has an SDS record in the project.');
      }
      const attachment=file?.size?await store.attachment(file,v.projectId):undefined;
      await put('sds',{...fields,id:slug(),materialId,attachment,status:'Needs review'},'SDS saved for mentor verification.');
    },
    'verify-sds':async(v,f)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const s=find('sds',f.dataset.id);
      await put('sds',{...s,revision:v.revision,status:'Verified',verifiedBy:ui.actor.name,verifiedAt:new Date().toISOString()},'SDS verified.');
    },
    reserve:async v=>{
      if(v.start>=v.end)throw new Error('End time must be after the start time.');
      const conflict=data().reservations.find(r=>overlap(r,v));
      if(conflict)throw new Error('That equipment is already booked until '+conflict.end+'. Choose a later start or another date.');
      await put('reservations',{...v,id:slug()},'Equipment reserved.');
    },
    'culture-addition':async(v,f)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const sample=find('samples',f.dataset.id);
      if(!cultureIsActive(sample))throw new Error('This culture has ended.');
      if(cultureDay(sample.cultureStart)===null||sample.cultureStart!==v.start) {
        throw new Error('The culture start date changed. Open the addition form again.');
      }
      const offset=Number(v.offset);
      if(!v.offset?.trim()||!Number.isSafeInteger(offset)||offset<0)throw new Error('Enter a whole culture day of zero or more.');
      const additions={...sample.cultureAdditions};
      const addition=value(v.addition);
      if(addition)additions[offset]=addition;
      else delete additions[offset];
      await put('samples',{...sample,cultureAdditions:additions},'Culture addition saved.');
    },
    'culture-start':async(v,f)=>{
      const sample=find('samples',f.dataset.id);
      if(!cultureIsActive(sample))throw new Error('This culture has ended.');
      if((v.cultureStart||!isReviewer())&&!isCalendarDate(v.cultureStart))throw new Error('Enter a valid Day 0 date.');
      const plan=data().protocols.find(item=>item.id===v.protocolId&&item.projectId===sample.projectId&&item.status==='Approved');
      if(v.protocolId&&!plan)throw new Error('Select a current approved plan from this project.');
      const reassignment=isReviewer()&&v.ownerUserId?selectedCultureOwner(f,sample.projectId,v.ownerUserId):{};
      await put('samples',{...sample,cultureStart:v.cultureStart,cultureProtocolId:plan?.id||null,
        ...reassignment},'Culture tracking saved.');
    },
    'end-culture':async(_,f)=>{
      const culture=find('samples',f.dataset.id);
      const endedAt=await store.endCulture(culture.id,ui.actor);
      await refresh();
      showCulture({...culture,endedAt});
      toast('Culture ended.');
    },
    sample:async (v,f)=>{
      const title=value(v.title,120);
      if(!title)throw new Error('Enter a cell culture name.');
      const assignment=isReviewer()?selectedCultureOwner(f,v.projectId,v.ownerUserId):{owner:ui.actor.name,ownerUserId:ui.actor.id};
      const culture={title,projectId:v.projectId,...assignment,id:slug()};
      await put('samples',culture,'Culture saved.',false);
      showCulture(culture);
    },
    deadline:async v=>{if(!value(v.title))throw new Error('Enter a milestone title.');await put('deadlines',{...v,id:slug()},'Deadline added.');},
    announcement:async v=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      if(!value(v.title))throw new Error('Enter an announcement.');
      await put('feedback',{projectId:v.projectId,title:value(v.title,500),author:ui.actor.name,date:day(),id:slug()},'Announcement posted.');
    },
    handoff:async(v,f)=>{
      const t=find('tasks',f.dataset.id);
      if(t.done||!value(v.note))throw new Error('Choose an outstanding task and enter a note.');
      if(data().handoffs.some(h=>h.taskId===t.id&&h.status==='Open'))throw new Error('An assistance request already exists for this task.');
      await put('handoffs',{projectId:t.projectId,taskId:t.id,title:t.title,note:value(v.note,1500),requester:ui.actor.name,date:day(),status:'Open',id:slug()},'Mentor assistance requested.');
    },
    'resolve-handoff':async(v,f)=>{
      if(!isReviewer())throw new Error('Mentor access is required.');
      const h=find('handoffs',f.dataset.id);
      if(!value(v.response))throw new Error('Enter a follow-up message.');
      await put('handoffs',{...h,status:'Reviewed',response:value(v.response,1500),reviewedAt:new Date().toISOString()},'Follow-up recorded.');
    },
    'save-paper':async(v,f)=>{
      const p=ui.papers[Number(f.dataset.id)];
      if(!p)throw new Error('Publication unavailable.');
      await saveLibraryPaper({projectId:v.projectId,title:value(p.title,180),url:p.url,
        publisherUrl:p.publisherUrl,source:p.source,citation:paperCitation(p),notes:value(v.notes,3000)});
    }
  };
  actions['submit-protocol']=async()=>{
    if(!protocolDraft)return;
    const {record,attachment}=protocolDraft;
    if(attachment&&!record.attachment)record.attachment=await store.attachment(attachment,record.projectId);
    await put('protocols',record,'Protocol submitted for mentor review.');
    protocolDraft=null;navigate('planner');
  };
  actions['edit-protocol']=()=>{
    const record=protocolDraft?.record;
    if(!record)return;
    actions['new-protocol'](record.projectId);
    const fields=document.querySelector('#modal form').elements;
    fields.title.value=record.title;fields.start.value=record.start;fields.source.value=record.source;fields.sequence.checked=record.sequence;
  };
  return {actions,forms,recordOrderRequest,search(query){
    const q=value(query,100).toLowerCase();
    const d=data();
    const items=[['projects','project'],['tasks','task'],['protocols','protocol'],['sds','sds'],['documents','document']]
      .flatMap(([kind,action])=>d[kind].filter(item=>item.title?.toLowerCase().includes(q)).map(item=>[item,action]));
    document.querySelector('#search-results').innerHTML=items.length?list(items.slice(0,20).map(([x,a])=>row('search','teal',x.title,a,btn('Open',a,'','secondary',x.id))).join('')):empty('No results','Try another term.');
  }};
}
function modalIs(title){return document.querySelector('#modal')?.open&&document.querySelector('#dialog-title')?.textContent===title;}
function printPage(title,body){
  const printWindow=window.open('','benchflow-print','width=820,height=780');
  if(!printWindow)throw new Error('Allow pop-ups to open the printable document.');
  printWindow.opener=null;
  printWindow.document.title=title;
  printWindow.document.body.innerHTML=`<main style="font:16px/1.5 system-ui, sans-serif;max-width:740px;margin:30px auto;white-space:pre-wrap"><h1>${esc(title)}</h1>${body}</main>`;
  printWindow.focus();
  printWindow.print();
}
export function orderRequestText(question){
  const text=question.trim().replace(/^please\s+/i,'');
  const prefix=/^(?:(?:i want|i need|i would like|i['’]d like)\s+to\s+|(?:can|could|would) you\s+)?(?:order|request|buy)(?=\s|[,:.!?]|$)/i;
  const match=text.match(prefix);
  if(!match)return undefined;
  return text.slice(match[0].length).trim().replace(/^[,:]\s*|[.!?]$/g,'').trim();
}

export function coachAnswer(question,d){
  const q=question.toLowerCase(), named=d.projects.find(p=>q.includes(p.title.toLowerCase()));
  const scoped=kind=>{
    const records=kind==='tasks'?activeCultureTasks(d):d[kind];
    return named?records.filter(x=>x.projectId===named.id):records;
  };
  const b=briefing(named?[named]:d.projects,scoped('tasks'),scoped('reservations'));
  const line=(x,name='title')=>'• '+x[name];
  if(/sds|safety/.test(q)){
    const needs=scoped('sds').filter(s=>s.status!=='Verified');
    return {text:needs.length?'SDS records awaiting review\n'+needs.map(x=>line(x)+' · '+x.product+' · '+projectLabel(d,x.projectId)).join('\n'):'There are no recorded SDS items awaiting review in this scope. Check Lab Reports for complete project coverage.',projectId:needs[0]?.projectId||named?.id,recordId:needs[0]?.id,sourceLabel:'Open SDS record',sourceAction:'sds'};
  }
  if(/reservation|equipment|available|rotary|reader/.test(q)){
    const reservations=b.reservations.filter(r=>q.includes('rotary')?r.equipment.toLowerCase().includes('rotary'):q.includes('reader')?r.equipment.toLowerCase().includes('reader'):true);
    return {text:reservations.length?'Upcoming bookings\n'+reservations.slice(0,6).map(x=>line(x,'equipment')+' · '+pretty(x.date)+' '+x.start+'–'+x.end).join('\n'):'No matching upcoming bookings are on record. Check Lab Resources for equipment and timing.',projectId:reservations[0]?.projectId};
  }
  if(/plan|report|discussion|writing/.test(q)){
    const doc=scoped('documents').find(x=>q.includes('report')||q.includes('discussion')?x.kind==='Report':x.kind==='Plan');
    const missing=doc?reportOutline(doc.kind).filter(x=>!doc.sections[x]):[];
    return {text:doc?`${doc.title} · ${doc.status}\n${missing.length?'Sections without text: '+missing.join(', ')+'.':'All outline sections have text.'}\nWhat evidence or citations support your main claims?`:'Create a research plan or report in Research Studio to get outline feedback.',projectId:doc?.projectId,recordId:doc?.id,sourceLabel:'Open source document',sourceAction:'document'};
  }
  if(/deadline/.test(q)){
    const events=scoped('deadlines').filter(x=>x.date>=day()).sort((a,b)=>a.date.localeCompare(b.date));
    return {text:events.length?events.slice(0,6).map(x=>line(x)+' · '+pretty(x.date)).join('\n'):'No upcoming deadlines are recorded.',projectId:events[0]?.projectId};
  }
  if(/day|task|overdue|tomorrow|material|prep/.test(q)){
    if(named?.stage&&/what.*day/.test(q)&&!/today|tomorrow/.test(q))return {text:named.title+' · '+named.stage,projectId:named.id};
    const tasks=q.includes('tomorrow')?scoped('tasks').filter(t=>!t.done&&t.date===day(1)):q.includes('overdue')?b.late:b.today;
    return {text:tasks.length?tasks.map(x=>line(x)+' · '+projectLabel(d,x.projectId)+(x.time?' at '+x.time:'')).join('\n'):'No matching tasks are recorded in this scope.',projectId:tasks[0]?.projectId};
  }
  return {text:'I can look up recorded tasks, deadlines, equipment reservations, SDS review status, or writing outlines. Include the project title to narrow the results.',projectId:named?.id};
}
