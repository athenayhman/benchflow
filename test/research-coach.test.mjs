import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import test from 'node:test';

const source=stripTypeScriptTypes(await readFile(new URL('../supabase/functions/research-coach/index.ts',import.meta.url),'utf8'));
const site='http://localhost:4173';
const projectId='2fdb811c-0ffc-4ddc-9d84-67bd3e298730';
const recordFixture=[
  {kind:'tasks',data:{title:'PRIVATE-TASK',done:false}},
  {kind:'tasks',data:{done:true}},
  {kind:'protocols',data:{status:'Submitted',protocol:'PRIVATE-PROTOCOL'}},
  {kind:'sds',data:{status:'Needs review',url:'https://private.invalid'}},
  {kind:'documents',data:{kind:'Plan',status:'Draft',sections:{Rationale:'PRIVATE-NOTES',Hypothesis:' '}}},
  {kind:'documents',data:{kind:'Unknown',status:'Draft',sections:{Rationale:'PRIVATE-NOTES'}}}
];
function makeFunction({authenticated=true,member=true,quota=true,key='fake-openai-key'}={}){
  const calls=[];
  const vars={OPENAI_API_KEY:key,SUPABASE_URL:'https://supabase.invalid',SUPABASE_PUBLISHABLE_KEY:'fake-publishable-key'};
  let handler;
  runInNewContext(source,{
    Deno:{env:{get:name=>vars[name]},serve:fn=>{handler=fn;}},
    Response,Headers,AbortSignal,console,
    fetch:async(url,options)=>{
      calls.push({url,options});
      const path=new URL(url).pathname;
      if(path==='/auth/v1/user')return Response.json(authenticated?{id:'fixture-user'}:{},{status:authenticated?200:401});
      if(path==='/rest/v1/projects')return Response.json(member?[{id:projectId}]:[]);
      if(path==='/rest/v1/project_records')return Response.json(recordFixture);
      if(path==='/rest/v1/rpc/claim_coach_request')return Response.json(quota);
      if(path==='/v1/responses')return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({answer:'Which evidence best supports your claim?'})}]}]});
      throw new Error('Unexpected URL');
    }
  });
  return {handler,calls};
}
const post=(topic='writing', origin=site, token='Bearer fixture-session')=>new Request('https://edge.invalid/research-coach',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:token}:{})},
  body:JSON.stringify({topic,projectId})
});

test('hosted availability responds to the app origin and reflects presence of the secret',async()=>{
  for(const key of ['', 'fixture-key']){
    const {handler,calls}=makeFunction({key});
    const response=await handler(new Request('https://edge.invalid/research-coach',{headers:{Origin:site}}));
    assert.equal(response.headers.get('access-control-allow-origin'),site);
    assert.deepEqual(await response.json(),{available:Boolean(key)});
    assert.equal(calls.length,0);
  }
});
test('writing coaching authenticates the student, checks project access and quota, and sends only authorized aggregates',async()=>{
  const {handler,calls}=makeFunction();
  const response=await handler(post());
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{answer:'Which evidence best supports your claim?',projectId});
  assert.deepEqual(calls.map(c=>new URL(c.url).pathname),[
    '/auth/v1/user','/rest/v1/projects','/rest/v1/project_records','/rest/v1/rpc/claim_coach_request','/v1/responses'
  ]);
  assert.equal(calls[2].options.headers.Authorization,'Bearer fixture-session');
  const {options}=calls.at(-1);
  const modelRequest=JSON.parse(options.body);
  assert.equal(modelRequest.model,'gpt-4.1-mini');
  assert.equal(modelRequest.store,false);
  assert.equal(modelRequest.text.format.strict,true);
  assert.deepEqual(JSON.parse(modelRequest.input),{
    openTasks:1,pendingProtocols:1,unverifiedSds:1,writing:[{kind:'Plan',status:'Draft',filled:1}]
  });
  assert.doesNotMatch(options.body,/PRIVATE-|private\.invalid|fixture-session|fixture-user|2fdb811c/);
});
test('briefing requests use the administrative prompt',async()=>{
  const {handler,calls}=makeFunction();
  assert.equal((await handler(post('briefing'))).status,200);
  assert.match(JSON.parse(calls.at(-1).options.body).instructions,/administrative briefing/);
});
test('untrusted origins, missing or invalid sessions, and inaccessible projects never reach OpenAI',async()=>{
  for(const [env,request,status] of [
    [{},post('writing','https://other.invalid'),403],
    [{},post('writing',site,''),401],
    [{authenticated:false},post(),401],
    [{member:false},post(),404],
    [{key:''},post(),503],
    [{quota:false},post(),429]
  ]){
    const {handler,calls}=makeFunction(env);
    assert.equal((await handler(request)).status,status);
    assert.ok(calls.every(c=>!c.url.startsWith('https://api.openai.com')));
  }
});
