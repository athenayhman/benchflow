export const day = (offset = 0, base = new Date()) => {
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
export const parseDay = value => new Date(value + 'T12:00:00');
export const pretty = (value, options = {month:'short', day:'numeric'}) =>
  value ? new Intl.DateTimeFormat('en-US', options).format(parseDay(value)) : 'Unscheduled';
const reviewTimeFormat=new Intl.DateTimeFormat('en-CA',{
  timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
export function reviewLocalTime(now=new Date()) {
  const parts=Object.fromEntries(reviewTimeFormat.formatToParts(now).map(({type,value})=>[type,value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}
export const slug = () => crypto.randomUUID();
export const overlap = (a, b) => a.date === b.date && a.equipment === b.equipment && a.start < b.end && b.start < a.end;
export const taskOrder = (a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');
export const due = (tasks, date = day()) => tasks.filter(task => task.date <= date && !task.done).sort(taskOrder);
export const progress = tasks => tasks.length ? Math.round(100 * tasks.filter(task => task.done).length / tasks.length) : 0;
export const isHttps = value => {
  try {const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password;}
  catch {return false;}
};
export function canDeletePaper(paper,kind,actor,live) {
  if(kind!=='literature'&&(kind!=='review_readings'||!isHttps(paper.url)))return false;
  return ['mentor','admin'].includes(actor.role)||Boolean(
    actor.id&&(paper.createdBy===actor.id||(!live&&!paper.createdBy&&kind==='literature'&&paper.projectId===actor.projectId))
  );
}

export function extractMilestones(source) {
  return source.split(/\r?\n/).flatMap((line,index) => {
    const match = line.match(/^\s*Day\s+(\d{1,3})\s*[:–-]\s*(.+?)\s*$/i);
    if (!match || Number(match[1]) < 1 || Number(match[1]) > 366) return [];
    return [{title: match[2].slice(0,180), offset:Number(match[1])-1, line:index+1}];
  }).slice(0,40);
}
export function nextTask(tasks, task) {
  return task.dependsOn ? tasks.find(candidate => candidate.id === task.dependsOn && !candidate.done) : undefined;
}
export function reportOutline(kind) {
  return kind === 'Plan'
    ? ['Research question','Scientific rationale','Background and literature review','Hypothesis','Independent variables','Dependent variables','Controlled variables','Materials','Methodology','Risk and safety assessment','Data analysis methods','Expected outcomes','Timeline','Bibliography']
    : ['Abstract','Introduction','Background and literature review','Materials and methods','Results','Discussion','Conclusion','Limitations','Future directions','References'];
}
export function briefing(projects, tasks, reservations, today = day()) {
  return {
    today: tasks.filter(t => t.date === today && !t.done),
    late: tasks.filter(t => t.date < today && !t.done),
    reservations: reservations.filter(r => r.date >= today).sort((a,b)=>taskOrder({...a,time:a.start},{...b,time:b.start})),
    active: projects.filter(p => p.status === 'Active'),
  };
}

export function ownsSample(sample, student) {
  if (!student?.id) return false;
  if (sample.ownerUserId) return sample.ownerUserId === student.id;
  const normalize = value => String(value || '').trim().toLowerCase();
  const owner = normalize(sample.owner);
  if (!student.email) return Boolean(owner) && owner === normalize(student.name);
  if (owner === normalize(student.email)) return true;
  return sample.createdBy === student.id &&
    (!owner || owner === normalize(student.name) || owner === normalize(student.email.split('@')[0]));
}

export const cultureIsActive = culture => !culture.endedAt && !/^(archived|completed|terminated|ended)$/i.test(culture.status||'');

export function cultureEndLabel(culture) {
  const ended=culture.endedAt&&new Date(culture.endedAt);
  if(!ended||!Number.isFinite(ended.getTime()))return 'Ended culture';
  return 'Ended '+new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric'
  }).format(ended);
}

export function activeCultureTasks(data) {
  const ended=new Set(data.samples.filter(culture=>!cultureIsActive(culture)).map(culture=>culture.id));
  return data.tasks.filter(task=>task.done||!ended.has(task.sampleId));
}

export function studentActivity(data,student) {
  if(!student.projectId)return {cultures:[],protocols:[],experiments:[]};
  const cultures=data.samples.filter(culture=>culture.projectId===student.projectId&&ownsSample(culture,student)&&cultureIsActive(culture));
  const activeIds=new Set(cultures.map(culture=>culture.id));
  const tasks=data.tasks.filter(task=>task.projectId===student.projectId&&(!task.sampleId||activeIds.has(task.sampleId)));
  const protocols=data.protocols.filter(protocol=>protocol.projectId===student.projectId&&(
    protocol.status==='Submitted'||(protocol.status==='Approved'&&
      (!tasks.some(task=>task.protocolId===protocol.id)||tasks.some(task=>task.protocolId===protocol.id&&!task.done)))
  ));
  const experiments=tasks.filter(task=>task.type==='Experiment'&&!task.done);
  return {cultures,protocols,experiments};
}

export function studentWorkspace(data, student) {
  const project = student?.projectId
    ? data.projects.find(item=>item.id===student.projectId)
    : data.projects[0];
  const ownedSamples = data.samples.filter(sample=>sample.projectId===project?.id && ownsSample(sample,student));
  const sampleIds = new Set(ownedSamples.map(sample=>sample.id));
  return Object.fromEntries(Object.entries(data).map(([kind, records])=>[
    kind,
    kind==='projects' ? (project?[project]:[]) : kind==='samples' ? ownedSamples
      : records.filter(record=>project&&record.projectId===project.id&&(!record.sampleId||sampleIds.has(record.sampleId)))
  ]));
}
export const workspaceHome = role => role === 'student' ? 'projects' : 'overview';

export const competitionKind='Competition date';
export const defaultCompetition={title:'Science fair',date:'2027-03-13'};
export const stemWizardHelp='https://www.stemwizard.com/login/';

export function isStemWizardPortal(value) {
  if(!isHttps(value))return false;
  const url=new URL(value);
  return !url.port&&!url.search&&!url.hash&&
    (url.hostname==='stemwizard.com'||url.hostname.endsWith('.stemwizard.com'));
}

export function studentCompetition(deadlines,actorId) {
  if(!actorId)return undefined;
  return deadlines.findLast(item=>item.kind===competitionKind&&item.ownerUserId===actorId);
}

function calendarTimestamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value ? date.getTime() : NaN;
}

export function competitionCountdown(date,today=reviewLocalTime().slice(0,10)) {
  const remaining=(calendarTimestamp(date)-calendarTimestamp(today))/86_400_000;
  if(!Number.isFinite(remaining))return '';
  if(remaining<0)return 'Competition date passed';
  if(remaining===0)return 'Competition today';
  return remaining+(remaining===1?' day left':' days left');
}

export const isCalendarDate = value => Number.isFinite(calendarTimestamp(value));

export function cultureDay(start, today = day()) {
  const elapsed = (calendarTimestamp(today) - calendarTimestamp(start)) / 86_400_000;
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
}

export function cultureDayLabel(start, today = day()) {
  const elapsed = cultureDay(start, today);
  return elapsed !== null ? 'Day ' + elapsed : isCalendarDate(start) ? 'Not started yet' : 'Day 0 not recorded';
}
