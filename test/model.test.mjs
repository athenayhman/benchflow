import test from 'node:test';
import assert from 'node:assert/strict';
import { day, overlap, due, nextTask, extractMilestones, isHttps, progress, briefing } from '../public/model.mjs';
import { createWord } from '../public/export.mjs';
import { seed } from '../public/demo.mjs';

test('day offsets cross month and year boundaries using local calendar dates',()=>{
  assert.equal(day(1,new Date(2026,11,31,23)), '2027-01-01');
  assert.equal(day(-1,new Date(2028,2,1,1)), '2028-02-29');
});
test('explicit milestone extraction records offsets and source lines',()=>{
  assert.deepEqual(extractMilestones('notes\r\nDay 2: Check labels\r\nDay 0: Invalid\r\nDay 3 – Review report'),[
    {title:'Check labels',offset:1,line:2},{title:'Review report',offset:2,line:4}
  ]);
  assert.deepEqual(extractMilestones('Review report tomorrow'),[]);
  assert.equal(extractMilestones('Day 366: Review files')[0].offset,365);
  assert.equal(extractMilestones('Day 367: Review files').length,0);
});
test('back-to-back reservations are allowed, overlapping reservations conflict',()=>{
  const booking={equipment:'Reader',date:'2026-12-10',start:'10:00',end:'11:00'};
  assert.equal(overlap(booking,{...booking,start:'11:00',end:'12:00'}),false);
  assert.equal(overlap(booking,{...booking,start:'10:59',end:'12:00'}),true);
  assert.equal(overlap(booking,{...booking,date:'2026-12-11'}),false);
});
test('task counts, dependency gating and progress use persisted completion state',()=>{
  const model=seed(), t=model.tasks.find(x=>x.id==='t6'), prerequisite=nextTask(model.tasks,t);
  assert.equal(prerequisite.id,t.dependsOn);
  assert.equal(due(model.tasks).length,5);
  assert.equal(briefing(model.projects,model.tasks,model.reservations).today.length,4);
  prerequisite.done=true;
  assert.equal(nextTask(model.tasks,t),undefined);
  assert.equal(progress([t,prerequisite]),50);
});
test('SDS URLs require HTTPS without embedded credentials',()=>{
  assert.equal(isHttps('https://example.org/sds'),true);
  assert.equal(isHttps('https://secret@example.org/sds'),false);
  assert.equal(isHttps('javascript:alert(1)'),false);
  assert.equal(isHttps('http://example.org'),false);
});
test('Word export includes OOXML parts and escapes user-supplied text',async()=>{
  const blob=createWord('A & B',[['Results','a < b\nSecond line']]);
  assert.match(blob.type,/wordprocessingml/);
  const bytes=await blob.arrayBuffer();
  assert.equal(new DataView(bytes).getUint32(0,true),0x04034b50);
  const contents=new TextDecoder().decode(bytes);
  assert.match(contents,/word\/document.xml/);
  assert.match(contents,/A &amp; B/);
  assert.match(contents,/a &lt; b/);
  assert.match(contents,/Second line/);
});


test('student countdown uses calendar days and accepts only HTTPS STEM Wizard portals',async()=>{
  const {competitionCountdown,competitionKind,defaultCompetition,isStemWizardPortal,studentCompetition}=await import('../public/model.mjs');
  assert.equal(competitionCountdown(defaultCompetition.date,'2026-12-11'),'92 days left');
  assert.equal(competitionCountdown(defaultCompetition.date,'2026-12-12'),'91 days left');
  assert.equal(competitionCountdown('2027-03-15','2027-03-13'),'2 days left');
  assert.equal(competitionCountdown('2027-03-15','2027-03-14'),'1 day left');
  assert.equal(competitionCountdown('2027-03-15','2027-03-15'),'Competition today');
  assert.equal(competitionCountdown('2027-03-15','2027-03-16'),'Competition date passed');
  assert.equal(competitionCountdown('2027-02-29','2027-02-28'),'');
  assert.equal(isStemWizardPortal('https://my-fair.stemwizard.com/'),true);
  for(const url of ['https://stemwizard.com.example.org/','https://stemwizard.com@example.org/','http://demo.stemwizard.com/','https://demo.stemwizard.com/?token=test']){
    assert.equal(isStemWizardPortal(url),false,url);
  }
  const own={kind:competitionKind,ownerUserId:'first',date:'2027-03-15'};
  assert.equal(studentCompetition([own,{kind:competitionKind,ownerUserId:'second'}],'first'),own);
  assert.equal(studentCompetition([own],'second'),undefined);
});
