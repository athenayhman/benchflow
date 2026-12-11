import http from 'node:http';
import {readFile} from 'node:fs/promises';

const mime = {html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',svg:'image/svg+xml',pdf:'application/pdf'};
const config = {
  url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  key: process.env.SUPABASE_PUBLISHABLE_KEY || '',
  ai: process.env.BENCHFLOW_AI_ENABLED === 'true',
};
if (!config.url || !config.key) {config.url=''; config.key=''; config.ai=false;}
const upstream = config.url ? new URL(config.url) : null;
if (upstream && upstream.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(upstream.hostname)) throw new Error('Supabase URL must use HTTPS.');
const connections = ["'self'", 'https://eutils.ncbi.nlm.nih.gov', 'https://api.crossref.org', ...(upstream ? [upstream.origin, upstream.origin.replace(/^http/, 'ws')] : [])].join(' ');
const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src "+connections+"; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
  const route = (req.url || '/').split('?')[0];
  const send = (status,type,body) => res.writeHead(status,{'Content-Type':type}).end(req.method === 'HEAD' ? undefined : body);
  if (route === '/config.json') {
    res.setHeader('Cache-Control','no-store');
    return send(200,'application/json',JSON.stringify(config));
  }
  if (route === '/health') return send(200,'application/json','{"status":"ok"}');
  const name = route === '/' || ['/welcome','/welcome/','/welcome/index.html','/lab','/lab/','/lab/index.html'].includes(route) ? 'index.html' : route.slice(1);
  if (!/^(?:[a-z-]+\.(?:html|css|mjs|svg)|protocols\/protocol-0[1-9]\.pdf)$/.test(name)) return send(404,'text/plain','Not found');
  try { return send(200,mime[name.split('.').pop()],await readFile(new URL('./public/'+name,import.meta.url))); }
  catch { return send(404,'text/plain','Not found'); }
});
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || '4173');
server.listen(port,host,()=>console.log('BenchFlow listening on http://'+host+':'+server.address().port));
