import { actors, demoCultureRoster, seed } from './demo.mjs';
import { canDeletePaper, cultureIsActive, day, overlap, ownsSample, parseDay, reviewLocalTime, slug } from './model.mjs';

const demoKey = 'benchflow.demo.v2';
const demoReviewKey = 'benchflow.demo.reviewSessions.v2';
const sessionKey = 'benchflow.session.v1';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
const readDemo = () => ({...seed(),...read(demoKey,{})});
let demo = readDemo();
let session = read(sessionKey, null);
let config = {};
let coachAvailable = false;
let memberships = [];
let activeLab = null;
let displayName = '';
let currentRecords = new Set();
let refreshPending;
const listeners = new Set();
const notify = () => listeners.forEach(listener => listener());
const persisted = () => {
  localStorage.setItem(demoKey, JSON.stringify(demo));
  notify();
};
addEventListener('storage', event => {
  if (event.key !== demoKey && event.key !== demoReviewKey) return;
  if (event.key === demoKey) demo = readDemo();
  notify();
});

function readDemoReviews() {
  const mentor={mentor:actors.mentor.name,mentorId:actors.mentor.id};
  return read(demoReviewKey,[
    {id:'demo-review-first',date:day(1),time:'15:30',...mentor},
    {id:'demo-review-second',date:day(3),time:'15:30',...mentor},
    {id:'demo-review-booked',date:day(5),time:'15:30',projectId:actors.studentTwo.projectId,...mentor}
  ]);
}

export const store = {
  get configured() { return !!config.url; },
  get aiEnabled() { return coachAvailable; },
  get live() { return !!session && !!config.url; },
  get role() { return activeLab?.role ?? 'student'; },
  get lab() { return activeLab?.laboratories?.name || 'Research workspace'; },
  get labs() { return memberships; },
  get labId() { return activeLab?.lab_id; },
  get user() { return session?.user; },
  get displayName() { return displayName; },
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  async init() {
    try { config = await (await fetch('/config.json')).json(); } catch { config = {}; }
    if (store.live) {
      try { await loadMemberships(); }
      catch (error) {
        if (error.status === 401 || error.status === 400) saveSession(null);
        else throw error;
      }
    }
    if (store.live) checkCoachAvailability();
  },
  async auth(email, password, signup) {
    const body = await request('/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), {method:'POST', body:{email,password}, anonymous:true});
    if (!body.access_token) return false;
    saveSession(body);
    await loadMemberships();
    checkCoachAvailability();
    notify();
    return true;
  },
  async logout() {
    try { if (store.live) await request('/auth/v1/logout', {method:'POST'}); }
    finally { saveSession(null); coachAvailable = false; activeLab = null; memberships = []; notify(); }
  },
  switchLab(id) {
    const membership = memberships.find(row => row.lab_id === id);
    if (membership) {
      activeLab = membership;
      localStorage.setItem('benchflow.lab', id);
      notify();
    }
  },
  async reviewSessions(actor) {
    if (store.live) {
      if (!activeLab) return [];
      const records=await request('/rest/v1/rpc/list_review_sessions',{
        method:'POST',body:{p_lab:activeLab.lab_id}
      });
      return records.map(record=>({
        id:record.id,date:record.session_date,time:record.starts_at,mentor:record.mentor_name,
        group:record.group_name,status:record.status,canManage:record.can_manage
      }));
    }
    return readDemoReviews().filter(slot=>actor.role!=='student'||slot.date+'T'+slot.time>reviewLocalTime()).map(slot=>{
      const own=actor.role==='student'&&slot.projectId===actor.projectId;
      return {id:slot.id,date:slot.date,time:slot.time,mentor:slot.mentor,
        group:own||actor.role!=='student'?demo.projects.find(project=>project.id===slot.projectId)?.title:null,
        status:!slot.projectId?'open':own?'mine':'booked',canManage:actor.id===slot.mentorId};
    });
  },
  async changeReviewSession(action,actor,{id,date,time,projectId}={}) {
    if (store.live) {
      if (!activeLab) throw new Error('Lab membership is required.');
      return request('/rest/v1/rpc/change_review_session',{method:'POST',body:{
        p_lab:activeLab.lab_id,p_action:action,p_id:id,p_date:date,p_time:time,p_project:projectId
      }});
    }
    const update=()=>{
      const records=readDemoReviews();
      const slot=records.find(item=>item.id===id);
      if(action==='publish') {
        if(actor.role==='student')throw new Error('Mentor access is required.');
        if(date+'T'+time<=reviewLocalTime())throw new Error('Choose a future date and time.');
        if(records.some(item=>item.mentorId===actor.id&&item.date===date))throw new Error('You already opened a review slot on that date.');
        records.push({id:slug(),date,time,mentor:actor.name,mentorId:actor.id});
      } else {
        if(!slot||slot.date+'T'+slot.time<=reviewLocalTime())throw new Error('That review slot is no longer available.');
        if(action==='book') {
          if(slot.projectId||actor.role!=='student'||actor.projectId!==projectId)throw new Error('That review slot is no longer available.');
          if(records.some(item=>item.date===slot.date&&item.projectId===projectId))throw new Error('Your group already has a review session on that date.');
          slot.projectId=projectId;
        } else if(action==='cancel') {
          if(actor.role!=='student'||slot.projectId!==projectId||actor.projectId!==projectId)throw new Error('You can cancel only your group’s review session.');
          delete slot.projectId;
        } else if(action==='remove') {
          if(slot.projectId||slot.mentorId!==actor.id)throw new Error('Only your own unbooked upcoming slots can be removed.');
          records.splice(records.indexOf(slot),1);
        } else throw new Error('Unknown review session action.');
      }
      localStorage.setItem(demoReviewKey,JSON.stringify(records));
    };
    if (globalThis.navigator?.locks) await navigator.locks.request(demoReviewKey,update);
    else update();
  },
  async cultureRoster() {
    if (!store.live) return structuredClone(demoCultureRoster);
    if (!activeLab || !['mentor','admin'].includes(store.role)) return [];
    const records = await request('/rest/v1/rpc/culture_student_roster', {
      method:'POST', body:{p_lab_id:activeLab.lab_id}
    });
    return records.map(record=>({projectId:record.project_id,studentId:record.student_id,name:record.student_name}));
  },
  async studentRoster() {
    if(!store.live)return demoCultureRoster.map(entry=>({id:entry.studentId,name:entry.name,projectId:entry.projectId}));
    if(!activeLab||!['mentor','admin'].includes(store.role))return [];
    const records=await request('/rest/v1/rpc/student_roster',{method:'POST',body:{p_lab:activeLab.lab_id}});
    return records.map(record=>({
      id:record.student_id,name:record.student_name,email:record.student_email,projectId:record.project_id
    }));
  },
  async endCulture(id,actor) {
    if(store.live)return request('/rest/v1/rpc/end_culture',{method:'POST',body:{p_id:id}});
    const culture=demo.samples.find(item=>item.id===id);
    if(!culture||(actor.role==='student'&&(culture.projectId!==actor.projectId||!ownsSample(culture,actor)))) {
      throw new Error('Only the assigned student or a lab mentor can end this culture.');
    }
    if(cultureIsActive(culture)) {
      culture.endedAt=new Date().toISOString();
      persisted();
    }
    return culture.endedAt;
  },
  async list() {
    if (!store.live) return structuredClone(demo);
    const result = Object.fromEntries(Object.keys(seed()).map(key => [key, []]));
    if (!activeLab) return result;
    const scope = 'lab_id=eq.' + encodeURIComponent(activeLab.lab_id);
    const [projects, records] = await Promise.all([
      request('/rest/v1/projects?select=*&' + scope + '&order=created_at.asc,id.asc'),
      request('/rest/v1/project_records?select=*&' + scope + '&order=created_at.asc')
    ]);
    result.projects = projects.map(row => ({...row.data, id:row.id, title:row.title}));
    currentRecords = new Set(records.map(row => row.id));
    for (const row of records) result[row.kind]?.push({
      ...row.data, id:row.id, projectId:row.project_id,
      ...(['samples','literature','review_readings'].includes(row.kind)?{createdBy:row.created_by}:{})
    });
    return result;
  },
  async put(kind, record, {updateOnly=false}={}) {
    if (!store.live) {
      if (kind === 'reservations' && demo.reservations.some(item=>item.id!==record.id&&overlap(item,record))) {
        throw new Error('This equipment is already reserved at that time.');
      }
      const items = demo[kind];
      const index = items.findIndex(item => item.id === record.id);
      if(updateOnly&&index<0)throw new Error('The record is no longer available.');
      if (index < 0) items.push(record);
      else items[index] = record;
      persisted();
      return;
    }
    if (!activeLab) throw new Error('Your account needs a laboratory membership.');
    const {id,projectId,title,createdBy,...attributes} = record;
    const row = kind === 'projects' ? {id, title, lab_id:activeLab.lab_id, data:attributes}
      : {id, kind, project_id:projectId, lab_id:activeLab.lab_id, data:{...attributes,...(title === undefined ? {} : {title})}};
    const table = kind === 'projects' ? 'projects' : 'project_records';
    const exists = kind !== 'projects' && (updateOnly||currentRecords.has(id));
    try {
      await request('/rest/v1/' + table + (exists ? '?id=eq.' + encodeURIComponent(id) : ''), {
        method:exists?'PATCH':'POST', body:row,
        headers:{Prefer:exists?'return=representation':'return=minimal'}
      }).then(result => {
        if (exists && !result?.length) throw new Error('The record could not be updated with your current permissions.');
      });
    } catch (error) {
      if (error.message.includes('equipment_time_no_overlap')) throw new Error('A reservation conflicts with this time. Try a different slot.');
      throw error;
    }
    notify();
  },
  async setTaskStatus(id, done) {
    await request('/rest/v1/rpc/set_task_status', {method:'POST',body:{p_id:id,p_done:done}});
    notify();
  },
  async approve(protocol, status, feedback) {
    if (store.live) {
      await request('/rest/v1/rpc/review_protocol', {method:'POST',body:{p_id:protocol.id,p_status:status,p_feedback:feedback}});
    } else {
      const index = demo.protocols.findIndex(item => item.id === protocol.id);
      if (demo.protocols[index]?.status !== 'Submitted') throw new Error('This protocol is no longer awaiting review.');
      demo.protocols[index] = {...protocol,status,feedback};
      if (status === 'Approved') {
        const tasks = protocol.milestones.map((m,index) => ({id:slug(),projectId:protocol.projectId,title:m.title,date:day(m.offset,parseDay(protocol.start)),time:'',type:'Review',source:protocol.title + ' · line ' + m.line,protocolId:protocol.id,done:false,index}));
        if (protocol.sequence) {
          for (let i=1; i<tasks.length; i+=1) tasks[i].dependsOn = tasks[i-1].id;
        }
        demo.tasks.push(...tasks);
      }
      persisted();
    }
    notify();
  },
  async attachment(file,projectId,reading=false) {
    if (file.size > (store.live ? 10_000_000 : 1_000_000)) throw new Error('This attachment exceeds the upload limit.');
    const id=slug();
    const path=projectId+'/'+(reading?id.slice(0,14)+'8'+id.slice(15):id);
    if (store.live) {
      await request('/storage/v1/object/benchflow-documents/' + path,{method:'POST',file});
    } else {
      const reader = new FileReader();
      const data = await new Promise((resolve,reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      try { localStorage.setItem('benchflow.file.' + path, data); }
      catch { throw new Error('Browser storage is full. Use a smaller document.'); }
    }
    return {path,name:file.name};
  },
  async discardReadingAttachment(attachment) {
    if(!store.live){localStorage.removeItem('benchflow.file.'+attachment.path);return;}
    await request('/storage/v1/object/benchflow-documents',{method:'DELETE',body:{prefixes:[attachment.path]}});
  },
  async cleanupPaperUploads() {
    if(!store.live||!activeLab)return;
    const pending=await request('/rest/v1/rpc/pending_paper_uploads',{
      method:'POST',body:{p_lab:activeLab.lab_id}
    });
    if(pending.length)await request('/storage/v1/object/benchflow-documents',{
      method:'DELETE',body:{prefixes:pending.map(item=>item.path)}
    });
  },
  async deletePaper(id,kind,actor) {
    if(store.live) {
      await request('/rest/v1/rpc/remove_saved_paper',{method:'POST',body:{p_id:id}});
      currentRecords.delete(id);
      notify();
      try {await store.cleanupPaperUploads();}
      catch {return {fileCleanupPending:true};}
      return {fileCleanupPending:false};
    }
    const paper=demo[kind]?.find(item=>item.id===id);
    if(!paper||!canDeletePaper(paper,kind,actor,false))throw new Error('Only the person who added this paper or a mentor can delete it.');
    demo[kind]=demo[kind].filter(item=>item.id!==id);
    demo.comments=demo.comments.filter(note=>note.projectId!==paper.projectId||note.targetId!==id);
    if(paper.attachment&&!Object.values(demo).some(records=>Array.isArray(records)&&
      records.some(record=>record.attachment?.path===paper.attachment.path))) {
      await store.discardReadingAttachment(paper.attachment);
    }
    persisted();
    return {fileCleanupPending:false};
  },
  async openAttachment(attachment) {
    const anchor = document.createElement('a');
    anchor.download = attachment.name;
    if (store.live) {
      const token = await accessToken();
      const response = await fetch(config.url+'/storage/v1/object/authenticated/benchflow-documents/'+attachment.path, {headers:{apikey:config.key,Authorization:'Bearer '+token}});
      if (!response.ok) throw new Error('Could not retrieve the document.');
      anchor.href = URL.createObjectURL(await response.blob());
      setTimeout(() => URL.revokeObjectURL(anchor.href), 60_000);
    } else {
      anchor.href = localStorage.getItem('benchflow.file.' + attachment.path);
      if (!anchor.href || !localStorage.getItem('benchflow.file.' + attachment.path)) throw new Error('Attachment is unavailable in this browser.');
    }
    anchor.click();
  },
  async coach(projectId, topic) {
    return request('/functions/v1/research-coach',{method:'POST',body:{projectId,topic}});
  },
  realtime() {
    if (!store.live) return () => {};
    let socket, heartbeat, retry, closed = false;
    async function connect() {
      try {
        const token = await accessToken();
        if (closed) return;
        const address = new URL('/realtime/v1/websocket',config.url);
        address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';
        address.search = new URLSearchParams({apikey:config.key,vsn:'1.0.0'}).toString();
        socket = new WebSocket(address);
        socket.onopen = () => {
          socket.send(JSON.stringify({topic:'realtime:benchflow',event:'phx_join',ref:'1',payload:{config:{broadcast:{self:false},presence:{key:''},postgres_changes:[{event:'*',schema:'public',table:'project_records'},{event:'*',schema:'public',table:'projects'}]},access_token:token}}));
          notify();
          heartbeat = setInterval(async () => {
            if (socket.readyState !== WebSocket.OPEN) return;
            try {
              const currentToken = await accessToken();
              if (currentToken !== token) {socket.close();return;}
              socket.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:String(Date.now())}));
            } catch { socket.close(); }
          }, 25000);
        };
        socket.onmessage = event => {
          const message = JSON.parse(event.data);
          if (message.event === 'postgres_changes') notify();
        };
        socket.onclose = () => {
          clearInterval(heartbeat);
          if (!closed) retry = setTimeout(connect,3000);
        };
      } catch { if (!closed) retry = setTimeout(connect,5000); }
    }
    connect();
    return () => {closed=true; clearInterval(heartbeat); clearTimeout(retry); socket?.close();};
  }
};

function saveSession(value) {
  session = value;
  if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
  else localStorage.removeItem(sessionKey);
}
async function accessToken() {
  if (!session) return null;
  if (session.expires_at * 1000 > Date.now() + 60000) return session.access_token;
  refreshPending ||= request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token},anonymous:true})
    .then(value => {saveSession(value);return value.access_token;})
    .finally(() => {refreshPending = undefined;});
  return refreshPending;
}
async function request(path, {method='GET',body,file,headers={},anonymous=false} = {}) {
  const token = anonymous ? null : await accessToken();
  const response = await fetch(config.url + path,{
    method, headers:{apikey:config.key,...(token ? {Authorization:'Bearer ' + token} : {}),...((body || file) ? {'Content-Type':file?.type || 'application/json'} : {}),...headers},
    body:file ?? (body ? JSON.stringify(body) : undefined)
  });
  const data = await response.text();
  let parsed;
  try { parsed = data ? JSON.parse(data) : null; } catch { parsed = null; }
  if (!response.ok) {
    const error = new Error(parsed?.message || parsed?.msg || parsed?.error_description || 'Backend request failed.');
    error.status = response.status;
    throw error;
  }
  return parsed;
}
async function checkCoachAvailability() {
  if (!config.ai || !store.live) return;
  const user = session.user.id;
  let available = false;
  try {
    const response = await fetch(config.url + '/functions/v1/research-coach', {
      headers: {apikey:config.key}, signal:AbortSignal.timeout(4000)
    });
    available = response.ok && (await response.json()).available === true;
  } catch { available = false; }
  if (session?.user?.id === user && available !== coachAvailable) {
    coachAvailable = available;
    notify();
  }
}
async function loadMemberships() {
  const id=encodeURIComponent(session.user.id);
  const [rows,profiles]=await Promise.all([
    request('/rest/v1/lab_memberships?user_id=eq.'+id+'&select=lab_id,role,laboratories(name)'),
    request('/rest/v1/profiles?id=eq.'+id+'&select=display_name').catch(()=>[])
  ]);
  memberships=rows;
  displayName=profiles[0]?.display_name?.trim()||'';
  activeLab = memberships.find(row => row.lab_id === localStorage.getItem('benchflow.lab')) ?? memberships[0] ?? null;
}
