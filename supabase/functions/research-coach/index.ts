type ResearchDocument = {
  kind: string;
  status: string;
  sections?: Record<string, string>;
};

const schema = {
  type: 'object',
  properties: { answer: { type: 'string' } },
  required: ['answer'],
  additionalProperties: false
};
const validId = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const knownKinds = new Set(['Plan', 'Report']);
const knownStatuses = new Set(['Draft', 'Submitted', 'Approved', 'Changes requested']);
const defaultOrigins = [
  'http://127.0.0.1:4173',
  'http://localhost:4173',
];

function publishableKey(): string {
  const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (keys) {
    const parsed = JSON.parse(keys);
    return parsed.default || Object.values<string>(parsed)[0] || '';
  }
  return Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
}

Deno.serve(async request => {
  const origin = request.headers.get('Origin');
  const trustedOrigins = (Deno.env.get('BENCHFLOW_APP_ORIGINS') || defaultOrigins.join(','))
    .split(',').map(item => item.trim());
  if (origin && !trustedOrigins.includes(origin)) return new Response('Origin unavailable', { status: 403 });
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  const reply = (body: object, status = 200) => {
    const jsonHeaders = new Headers(headers);
    jsonHeaders.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(body), { headers: jsonHeaders, status });
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method === 'GET') {
    return reply({ available: Boolean(Deno.env.get('OPENAI_API_KEY') && Deno.env.get('SUPABASE_URL')) });
  }
  if (request.method !== 'POST') return reply({ message: 'Use GET or POST.' }, 405);
  const token = request.headers.get('Authorization');
  if (!token?.startsWith('Bearer ')) return reply({ message: 'Sign in to continue.' }, 401);

  const base = Deno.env.get('SUPABASE_URL');
  const openai = Deno.env.get('OPENAI_API_KEY');
  const model = Deno.env.get('OPENAI_MODEL') || 'gpt-4.1-mini';
  try {
    const key = publishableKey();
    if (!base || !key) return reply({ message: 'AI coaching is not configured.' }, 503);
    const authHeaders = { apikey:key, Authorization:token };
    const user = await fetch(base + '/auth/v1/user', { headers:authHeaders, signal:AbortSignal.timeout(7000) });
    if (!user.ok || !(await user.json()).id) return reply({ message: 'Your session is unavailable. Sign in again.' }, 401);
    if (!openai) return reply({ message: 'AI coaching is not configured.' }, 503);
    const length = Number(request.headers.get('Content-Length'));
    if (length > 1024) return reply({ message: 'Request is too large.' }, 413);
    const raw = await request.text();
    if (raw.length > 1024) return reply({ message: 'Request is too large.' }, 413);
    let payload;
    try { payload = JSON.parse(raw); } catch { return reply({ message:'Invalid request.' }, 400); }
    if (typeof payload?.projectId !== 'string' || !validId.test(payload.projectId) || !['writing','briefing'].includes(payload.topic)) {
      return reply({ message: 'A project and an available coaching topic are required.' }, 400);
    }
    const projectId: string=payload.projectId;
    const project = await fetch(base + '/rest/v1/projects?select=id&id=eq.' + projectId, { headers:authHeaders, signal:AbortSignal.timeout(7000) });
    if (!project.ok) return reply({ message:'Project lookup failed.' }, 502);
    if (!(await project.json()).length) return reply({ message:'Project unavailable.' }, 404);

    const records = await fetch(base + '/rest/v1/project_records?select=kind,data&project_id=eq.' + projectId +
      '&kind=in.(documents,tasks,sds,protocols)&order=created_at.desc&limit=200', { headers:authHeaders, signal:AbortSignal.timeout(7000) });
    if (!records.ok) return reply({ message:'Project records are unavailable.' }, 502);
    const summary = { openTasks:0, pendingProtocols:0, unverifiedSds:0, writing:[] as {kind:string;status:string;filled:number}[] };
    for (const record of await records.json()) {
      if (record.kind === 'tasks' && record.data.done === false) summary.openTasks += 1;
      if (record.kind === 'protocols' && record.data.status === 'Submitted') summary.pendingProtocols += 1;
      if (record.kind === 'sds' && record.data.status !== 'Verified') summary.unverifiedSds += 1;
      if (record.kind === 'documents' && summary.writing.length < 12) {
        const doc:ResearchDocument = record.data;
        if (knownKinds.has(doc.kind) && knownStatuses.has(doc.status)) {
          const filled = Object.values(doc.sections || {}).filter(text => typeof text === 'string' && text.trim() !== '').length;
          summary.writing.push({ kind:doc.kind, status:doc.status, filled:Math.min(filled,14) });
        }
      }
    }

    const claim = await fetch(base + '/rest/v1/rpc/claim_coach_request',{
      method:'POST', headers:{...authHeaders,'Content-Type':'application/json'},
      body:JSON.stringify({p_project:projectId}), signal:AbortSignal.timeout(7000)
    });
    if (!claim.ok) return reply({message:'Could not reserve a coaching request.'},502);
    if (await claim.json() !== true) return reply({message:'Hourly coaching limit reached. Try again next hour.'},429);

    const instruction = payload.topic === 'writing'
      ? 'Give two concise writing-coach questions about outline coverage, citing evidence, or explaining limitations.'
      : 'Give a two-sentence administrative briefing about outstanding document reviews, open tasks, or SDS records.';
    const response = await fetch('https://api.openai.com/v1/responses', {
      method:'POST',
      headers:{ Authorization:'Bearer '+openai,'Content-Type':'application/json' },
      body:JSON.stringify({
        model, store:false, max_output_tokens:550,
        instructions:instruction+' Use only the supplied counts. Never write experimental procedures, offer laboratory advice, fabricate results or citations, or claim to have seen a document. Do not assert that a procedure is ready or safe to perform.',
        input:JSON.stringify(summary),
        text:{ format:{ type:'json_schema', name:'research_coach', strict:true, schema } }
      }), signal:AbortSignal.timeout(22000)
    });
    if (!response.ok) {
      console.warn('Coaching upstream status', response.status, response.headers.get('x-request-id') || '');
      return reply({ message:'The coaching service is temporarily unavailable.' }, 502);
    }
    const result = await response.json();
    const output = result.output?.flatMap((item:{content?:unknown[]}) => item.content || []).find((item:{type:string}) => item.type === 'output_text');
    if (!output?.text) return reply({ message:'No coaching answer was returned.' }, 502);
    const answer = JSON.parse(output.text).answer;
    if (typeof answer !== 'string' || !answer.trim()) return reply({ message:'No coaching answer was returned.' }, 502);
    return reply({ answer:answer.slice(0,2200), projectId });
  } catch {
    return reply({ message:'Coaching is temporarily unavailable.' }, 502);
  }
});
