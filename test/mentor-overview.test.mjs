import assert from 'node:assert/strict';
import test from 'node:test';
import {actors,seed} from '../public/demo.mjs';
import {day} from '../public/model.mjs';
import {mentor,overview,samples} from '../public/views.mjs';

test('mentor overview places tracked cultures in the right column with owners and current days',()=>{
  const data=seed();
  data.samples.push({id:'old-culture',projectId:'p1',title:'Archived fixture',cultureStart:day(-70),status:'Archived'});
  const output=overview(data,{role:'mentor',actor:actors.mentor});
  const [left,right]=output.split('class="stack mentor-right"');
  assert.match(left,/Welcome, Lab Mentor/);
  assert.match(left,/id="mentor-today"/);
  assert.doesNotMatch(left,/<div id="mentor-cultures"/);
  assert.match(right,/<div id="mentor-cultures"/);
  assert.match(right,/Day 5 — Check the culture record<\/strong>\s*<span>Student 1/);
  assert.match(left,/Day 5 — Check the culture record<\/strong><small>9:30 AM · Demo culture · Student 1/);
  assert.match(right,/Day 2 — Add the scheduled feed<\/strong>\s*<span>Student 2/);
  assert.match(left,/Day 2 — Add the scheduled feed<\/strong><small>9:00 AM · Culture monitoring record · Student 2/);
  assert.match(right,/data-action="sample" data-id="s3"/);
  assert.doesNotMatch(right,/Archived fixture|Archived comparison set/);
  assert.match(mentor(data),/Review queue[\s\S]*?Day 2 — Add the scheduled feed/);
});


test('approved entries follow the culture start date even without a separate task',()=>{
  const data=seed();
  data.tasks=data.tasks.filter(task=>task.id!=='t1');
  const plan=data.protocols.find(plan=>plan.id==='culture-demo-plan');
  plan.milestones.push({title:'Future entry',offset:3,line:2});
  const output=overview(data,{role:'mentor',actor:actors.mentor});
  assert.match(output,/Day 2 — Add the scheduled feed<\/strong><small>Culture monitoring record · Student 2/);
  assert.match(samples(data),/Culture monitoring record<\/strong><small>Day 2 — Add the scheduled feed · Student 2/);
  assert.doesNotMatch(output,/Future entry/);
  plan.status='Submitted';
  assert.doesNotMatch(overview(data,{role:'mentor',actor:actors.mentor}),/Add the scheduled feed/);
});


test('a completed culture task does not return as a second reminder on Today',()=>{
  const data=seed();
  data.tasks.find(task=>task.id==='culture-demo-addition').done=true;
  const [left,right]=overview(data,{role:'mentor',actor:actors.mentor}).split('class="stack mentor-right"');
  assert.doesNotMatch(left,/Check the culture record/);
  assert.match(right,/Check the culture record/);
});
