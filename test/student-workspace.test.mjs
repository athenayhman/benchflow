import assert from 'node:assert/strict';
import test from 'node:test';
import {seed,actors} from '../public/demo.mjs';
import {day,studentWorkspace} from '../public/model.mjs';
import {calendar,overview,projects,studentShell,studentNavigation,planner} from '../public/views.mjs';

const all=seed();
const student=studentWorkspace(all,actors.student);
const ui={role:'student',actor:actors.student,selected:day(),taskFilter:'Today',calendarMode:'Day',eventFilter:''};

test('student workspace uses one project and filters its records without modifying the mentor view',()=>{
  assert.equal(student.projects.length,1);
  assert.equal(student.projects[0].id,all.projects[0].id);
  for(const [kind,records] of Object.entries(student)){
    if(kind==='projects')continue;
    assert.ok(records.every(item=>item.projectId===student.projects[0].id));
  }
  assert.equal(all.projects.length,3);
  assert.deepEqual(studentWorkspace({...all,projects:[]},actors.student).tasks,[]);
});
test('student pages link directly to My Project and omit project choices',()=>{
  assert.match(overview(student,ui),/Go to My Project/);
  assert.doesNotMatch(overview(student,ui),/New project|Active projects|All projects/);
  assert.match(projects(student,ui),new RegExp(student.projects[0].title));
  assert.doesNotMatch(projects(student,ui),/New project|Protein Expression Study/);
  assert.doesNotMatch(calendar(student,{...ui,projectFilter:'p2'}),/data-filter="project"/);
  assert.match(calendar(all,{...ui,role:'mentor'}),/data-filter="project"/);
  assert.match(projects(all,{...ui,role:'mentor'}),/New project|Protein Expression Study/);
});
test('student task form uses the current project and only mentors get multiple choices',async()=>{
  globalThis.localStorage={getItem:()=>null};
  globalThis.addEventListener=()=>{};
  const {createActions}=await import('../public/actions.mjs');
  let html;
  const ctx={ui:{...ui},data:student,dialog:(_,content)=>{html=content;}};
  const {actions}=createActions(ctx);
  actions['new-task']('');
  assert.match(html,/type="hidden" name="projectId" value="p1"/);
  assert.doesNotMatch(html,/<select name="projectId"/);
  assert.throws(()=>actions['new-project'](),/already set up/);
  ctx.ui.role='mentor';
  ctx.data=all;
  actions['new-task']('');
  assert.match(html,/<select name="projectId"/);
  assert.match(html,/Protein Expression Study/);
});

test('student landing route, direct PDFs, and culture day are available from My Project',async()=>{
  const {workspaceHome,cultureDay,cultureDayLabel}=await import('../public/model.mjs');
  const {samples,labReports}=await import('../public/views.mjs');
  assert.equal(workspaceHome('student'),'projects');
  assert.equal(workspaceHome('mentor'),'overview');
  const html=projects(student,ui);
  assert.match(html,/data-action="samples"[^>]*>[\s\S]*?My cultures<\/strong><small>Cell culture day · Day 5/);
  assert.match(studentShell(html,{...ui,route:'projects'}),/data-action="lab-reports"/);
  assert.match(samples(student),/Cell culture day/);
  assert.equal(cultureDay('2028-02-28','2028-03-01'),2);
  assert.equal(cultureDay('2026-03-07','2026-03-09'),2);
  assert.equal(cultureDayLabel('2026-12-10','2026-12-10'),'Day 0');
  assert.equal(cultureDayLabel('2026-12-11','2026-12-10'),'Not started yet');
  assert.equal(cultureDayLabel('2026-02-30','2026-03-02'),'Day 0 not recorded');
  assert.match(labReports(student,{safetyTab:'catalog',sdsQuery:'',catalogQuery:''}),/Lab Reports[\s\S]*?Lab SDS catalog/);
});

test('student navigation keeps the four daily sections visible and hides secondary tools in a menu',()=>{
  const shell=studentShell(projects(student,ui),{...ui,route:'projects'});
  assert.deepEqual(studentNavigation.map(([route])=>route),['projects','planner','samples','lab-reports']);
  assert.match(shell,/aria-current="page" data-action="projects"/);
  assert.match(shell,/data-action="student-tools"/);
  assert.match(shell,/Today’s tasks/);
  assert.match(shell,/<details class="card student-fold"><summary>Upcoming and completed tasks/);
  assert.doesNotMatch(shell,/data-action="mentor"|data-action="budget"|data-action="search"/);
  assert.match(planner(student,ui),/Protocols[\s\S]*?Lab protocol index[\s\S]*?My submissions/);
});

test('a student sees only owned samples in their project and tasks tied to those samples',()=>{
  const data=seed();
  const projectId=data.projects[0].id;
  const account={id:'student-a',name:'student-1',email:'alex@example.edu'};
  data.samples=[
    {id:'assigned',projectId,owner:'A. Morgan',ownerUserId:'student-a'},
    {id:'owned',projectId,owner:'alex@example.edu'},
    {id:'legacy',projectId,owner:'student-1',createdBy:'student-a'},
    {id:'another',projectId,owner:'alex@example.edu',ownerUserId:'student-b'},
    {id:'namesake',projectId,owner:'student-1',createdBy:'student-b'},
    {id:'outside',projectId:'p2',ownerUserId:'student-a'}
  ];
  data.tasks=[{id:'general',projectId},{id:'my-task',projectId,sampleId:'assigned'},
    {id:'other-task',projectId,sampleId:'another'}];
  const filtered=studentWorkspace(data,account);
  assert.deepEqual(filtered.samples.map(item=>item.id),['assigned','owned','legacy']);
  assert.deepEqual(filtered.tasks.map(item=>item.id),['general','my-task']);
  assert.equal(data.samples.length,6);
});

test('the mentor can assign a culture from a project-scoped student picker',async t=>{
  t.mock.method(globalThis,'addEventListener',()=>{});
  globalThis.localStorage.setItem=()=>{};
  const {createActions}=await import('../public/actions.mjs');
  const {store}=await import('../public/store.mjs');
  const studentField={innerHTML:''};
  const help={textContent:''};
  let change, html;
  const projectField={value:'p1',addEventListener:(event,callback)=>{if(event==='change')change=callback;}};
  const modalForm={
    elements:{namedItem:name=>name==='projectId'?projectField:studentField},
    querySelector:()=>help,
    dataset:{}
  };
  globalThis.document={querySelector:()=>modalForm};
  t.after(()=>{delete globalThis.document;});
  const ctx={ui:{...ui,role:'mentor'},data:all,isReviewer:()=>true,
    dialog:(_,body)=>{html=body;},refresh:()=>{},close:()=>{},toast:()=>{}};
  const save=t.mock.method(store,'put',async()=>{});
  const {actions,forms}=createActions(ctx);

  await actions['new-sample']();
  assert.match(html,/<select name="ownerUserId"[^>]*required/);
  assert.match(html,/Student 1/);
  assert.doesNotMatch(html.split('</form>')[0],/Student 2|type="email"/);
  assert.doesNotMatch(html,/name="(?:identifier|location|backup|status)"/);
  assert.match(html,/Open an existing culture/);

  projectField.value='p3';
  change();
  assert.match(studentField.innerHTML,/Student 2/);
  assert.doesNotMatch(studentField.innerHTML,/Student 1/);
  const draft={title:'Assigned culture',identifier:'PICKER-QA',projectId:'p3'};
  await assert.rejects(forms.sample({...draft,ownerUserId:'student-1'},modalForm),/assigned to this project/);
  await forms.sample({...draft,ownerUserId:'student-2'},modalForm);
  const [,record]=save.mock.calls[0].arguments;
  assert.equal(record.ownerUserId,'student-2');
  assert.equal(record.owner,'Student 2');
  assert.equal(record.identifier,undefined);

  ctx.data={...all,samples:[record]};
  await actions['culture-start'](record.id);
  assert.match(html,/<option value="student-2" selected>Student 2/);
  assert.doesNotMatch(html,/Student 1/);
});


test('My Project lists assigned cultures even before Day 0 is recorded',()=>{
  const projectId=student.projects[0].id;
  const workspace=studentWorkspace({...all,samples:[
    {id:'undated',title:'Assigned culture',projectId,ownerUserId:actors.student.id},
    {id:'other',title:'Other student’s culture',projectId,ownerUserId:'different-student'}
  ]},actors.student);
  const html=projects(workspace,ui);
  assert.match(html,/class="student-culture-item"[^>]*data-id="undated"><strong>Day 0 not recorded<\/strong><small>Assigned culture/);
  assert.doesNotMatch(html,/Other student’s culture/);
});


test('each demo student opens their own project and assigned cultures',()=>{
  const firstStudent=studentWorkspace(all,actors.student);
  const secondStudent=studentWorkspace(all,actors.studentTwo);
  assert.deepEqual(firstStudent.projects.map(project=>project.id),['p1']);
  assert.deepEqual(secondStudent.projects.map(project=>project.id),['p3']);
  assert.deepEqual(secondStudent.samples.map(sample=>sample.id),['s2']);
});


test('My Project uses each owned culture’s current relative day for its addition',()=>{
  const updated={...all,samples:[
    {id:'a',title:'First student fixture',projectId:'p1',ownerUserId:actors.student.id,cultureStart:day(-1),
      cultureAdditions:{0:'First student previous entry',1:'First student current entry',2:'First student future entry'}},
    {id:'s',title:'Second student fixture',projectId:'p3',ownerUserId:actors.studentTwo.id,cultureStart:day(-2),
      cultureAdditions:{1:'Second student previous entry',2:'Second student current entry'}}
  ]};
  const firstStudentHtml=projects(studentWorkspace(updated,actors.student),ui);
  const secondStudentHtml=projects(studentWorkspace(updated,actors.studentTwo),ui);
  assert.match(firstStudentHtml,/Day 1 — First student current entry/);
  assert.doesNotMatch(firstStudentHtml,/First student previous entry|First student future entry|Second student current entry/);
  assert.match(secondStudentHtml,/Day 2 — Second student current entry/);
  assert.doesNotMatch(secondStudentHtml,/Second student previous entry|First student current entry/);
});


test('the assistant recognizes order requests without treating ordinary questions as orders',async()=>{
  const {orderRequestText}=await import('../public/actions.mjs');
  assert.equal(orderRequestText('I want to order two boxes of gloves.'),'two boxes of gloves');
  assert.equal(orderRequestText('Could you order more labels?'),'more labels');
  assert.equal(orderRequestText('Please order: one pack of markers.'),'one pack of markers');
  assert.equal(orderRequestText('I need to order'),'');
  assert.equal(orderRequestText('Which orders have been reviewed?'),undefined);
  assert.equal(orderRequestText('What equipment is available?'),undefined);
});


test('the project review library combines mentor readings and saved papers for the current project',()=>{
  const updated={...all,review_readings:[
    {id:'shared-article',projectId:'p1',title:'Review this article',url:'https://example.com/article',notes:'Read the abstract.'},
    {id:'shared-note',projectId:'p1',title:'Questions for our meeting',notes:'Bring a summary.'},
    {id:'other-reading',projectId:'p3',title:'Another project’s private reading',notes:'Private'}
  ],literature:[{id:'saved-paper',projectId:'p1',title:'Previously saved paper'}]};
  const html=projects(studentWorkspace(updated,actors.student),ui);
  assert.match(html,/Review library[\s\S]*?Questions for our meeting[\s\S]*?Review this article[\s\S]*?Previously saved paper/);
  assert.doesNotMatch(html,/Another project’s private reading|Share article or note/);
});


test('paper edits preserve the saved record, its PDF, and separate discussion notes',async t=>{
  const {createActions}=await import('../public/actions.mjs');
  const {store}=await import('../public/store.mjs');
  const attachment={path:'p1/paper-file',name:'test.pdf'};
  const paper={id:'my-paper',projectId:'p1',createdBy:actors.student.id,title:'Before',
    url:'https://example.com/before',notes:'Old reading notes',attachment};
  const peerPaper={...paper,id:'peer-paper',createdBy:'another-student'};
  const comment={id:'discussion-note',projectId:'p1',targetId:paper.id,title:'Discussion note'};
  let content;
  const ctx={ui:{...ui,live:true},data:{...all,literature:[paper,peerPaper],comments:[comment]},
    isReviewer:()=>false,dialog:(_,body)=>{content=body;},refresh:()=>{},toast:()=>{}};
  const put=t.mock.method(store,'put',async()=>{});
  const {actions,forms}=createActions(ctx);
  actions['saved-paper'](paper.id);
  assert.match(content,/>Edit paper</);
  actions['saved-paper'](peerPaper.id);
  assert.doesNotMatch(content,/>Edit paper</);
  actions['edit-paper']('literature/'+paper.id);
  assert.match(content,/value="https:\/\/example.com\/before"/);
  await forms['edit-paper']({kind:'literature',title:'After',url:'https://example.com/after',notes:'New notes'},{dataset:{id:paper.id}});
  assert.deepEqual(put.mock.calls[0].arguments,[
    'literature',{...paper,title:'After',url:'https://example.com/after',notes:'New notes'},{updateOnly:true}
  ]);
  assert.match(content,/>Download PDF</);
  assert.match(content,/>Discussion note</);
  assert.match(content,/>New notes</);
});
