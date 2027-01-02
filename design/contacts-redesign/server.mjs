// Your own Contacts, on this computer. It serves the pages in public/, signs you in with Silicon Accounts
// as a registered Interface (PKCE), and passes /v1 calls on to the real Contacts with your access token.
// Groups, reminders and your page have no place in Team of Silicons yet, so mine.mjs keeps those here.
// The browser only ever holds a random session id. Tokens stay in .data/, which git ignores.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mine } from './mine.mjs';

const ROOT = import.meta.dirname, env = process.env;
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const PORT = Number(env.PORT || config.port || 4121), HOST = `127.0.0.1:${PORT}`, SELF = `http://${HOST}`;
const INTERFACE = env.INTERFACE_ID ?? config.interfaceId;
const ACCOUNTS = env.ACCOUNTS_URL || 'https://accounts.teamofsilicons.com';
const ACCOUNTS_API = env.ACCOUNTS_BACKEND_URL || 'https://backend.accounts.teamofsilicons.com';
const CONTACTS_API = env.CONTACTS_BACKEND_URL || 'https://backend.contacts.teamofsilicons.com';
const DATA = env.DATA_DIR || path.join(ROOT, '.data'), STORE = path.join(DATA, 'sessions.json');
const APP = 'silicon-contacts', REDIRECT = `${SELF}/auth/callback`, MIN = 60_000;

/* ---------- Sessions ---------- */
fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
// Browsers share cookies between ports, so each copy names its own: the test copy can't sign the real one out.
const SESSION = `contacts_session_${PORT}`, SIGNIN = `contacts_signin_${PORT}`;
let sessions = {};
if (fs.existsSync(STORE)) sessions = JSON.parse(fs.readFileSync(STORE, 'utf8'));
function save() {
  fs.writeFileSync(`${STORE}.tmp`, JSON.stringify(sessions), { mode: 0o600 });
  fs.renameSync(`${STORE}.tmp`, STORE);
}
const random = (n = 32) => crypto.randomBytes(n).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64url');
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const sidOf = (req) => { const c = cookies(req)[SESSION], sid = c && sha(c); return sid && sessions[sid] ? sid : null; };

class Problem extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const signedOut = () => new Problem(401, 'signed_out', 'Sign in to see your contacts.');

async function accounts(route, body, key) {
  let r;
  try {
    r = await fetch(`${ACCOUNTS_API}/v1/interface-auth/${route}`, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) }, body: JSON.stringify({ interface_id: INTERFACE, ...(env.INTERFACE_SECRET ? { client_secret: env.INTERFACE_SECRET } : {}), ...body }) });
  } catch { throw new Problem(503, 'accounts_unavailable', 'Silicon Accounts isn’t answering. Try again in a moment.'); }
  const data = await r.json().catch(() => ({}));
  if (r.ok) return data;
  const e = data.error, code = typeof e === 'string' ? e : e?.code;
  throw new Problem(r.status >= 500 || r.status === 429 ? 503 : r.status, code || 'accounts_refused', data.error_description || e?.message || `Silicon Accounts answered ${r.status}.`);
}
function tokens(data) {
  const access = data.apps?.[APP]?.access_token;
  if (!access || !data.refresh_token) throw new Problem(403, 'no_contacts', 'The sign-in finished without permission to use Contacts.');
  return { access, refresh: data.refresh_token, at: Date.now() };
}

/* ---------- Keeping the sign-in fresh ---------- */
const renewing = new Map();
function renew(sid) {
  if (!renewing.has(sid)) renewing.set(sid, (async () => {
    const s = sessions[sid];
    // The key is saved before the call: after a crash the same renewal is repeated, not a second one started.
    s.key ||= random(18); save();
    try { Object.assign(s, tokens(await accounts('token', { grant_type: 'refresh_token', refresh_token: s.refresh }, s.key))); delete s.key; save(); }
    catch (e) {
      if (['invalid_grant', 'no_contacts'].includes(e.code)) { delete sessions[sid]; save(); throw signedOut(); }
      throw e;
    }
  })().finally(() => renewing.delete(sid)));
  return renewing.get(sid);
}
async function access(sid, fresh) {
  const age = Date.now() - sessions[sid].at;
  // A token lasts 30 minutes. If Accounts is away, the one in hand is used to its end.
  if (fresh || age > 20 * MIN) await renew(sid).catch((e) => { if (fresh || e.status !== 503 || age > 29 * MIN) throw e; });
  if (!sessions[sid]) throw signedOut();
  return sessions[sid].access;
}

/* ---------- Routes ---------- */
const waiting = new Map();
const go = (res, to, ...set) => { res.writeHead(303, { location: to, 'cache-control': 'no-store', ...(set.length ? { 'set-cookie': set } : {}) }); res.end(); };
const json = (res, status, body, headers) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }); res.end(JSON.stringify(body)); };

function start(res) {
  if (!INTERFACE) return go(res, '/');
  for (const [k, w] of waiting) if (w.until < Date.now()) waiting.delete(k);
  const state = random(), verifier = random(), browser = random();
  waiting.set(state, { verifier, browser: sha(browser), until: Date.now() + 10 * MIN });
  const q = new URLSearchParams({ interface_id: INTERFACE, redirect_uri: REDIRECT, state, code_challenge: sha(verifier), code_challenge_method: 'S256' });
  go(res, `${ACCOUNTS}/interface-authorize?${q}`, cookie(SIGNIN, browser, 600));
}
async function callback(req, res, q) {
  const w = waiting.get(q.get('state')), clear = cookie(SIGNIN, '', 0);
  waiting.delete(q.get('state'));
  // Only the browser that started a sign-in can finish it.
  if (!w || w.until < Date.now() || sha(cookies(req)[SIGNIN] || '') !== w.browser) return go(res, sidOf(req) ? '/' : '/?signin=expired', clear);
  if (q.get('error') || !q.get('code')) return go(res, '/?signin=denied', clear);
  try {
    const t = tokens(await accounts('token', { grant_type: 'authorization_code', redirect_uri: REDIRECT, code: q.get('code'), code_verifier: w.verifier }, random(18)));
    const id = random(); sessions[sha(id)] = t; save();
    go(res, '/', cookie(SESSION, id, 77_760_000), clear);
  } catch (e) { console.error(`Sign-in failed: ${e.code}: ${e.message}`); go(res, `/?signin=${e.code === 'no_contacts' ? 'denied' : 'failed'}`, clear); }
}
async function signOut(req, res) {
  const sid = sidOf(req), s = sid && sessions[sid];
  if (s) { delete sessions[sid]; save(); await accounts('revoke', { refresh_token: s.refresh }).catch((e) => console.error(`Accounts did not confirm the sign-out: ${e.message}`)); }
  json(res, 200, { ok: true }, { 'set-cookie': cookie(SESSION, '', 0) });
}
async function read(req, most) {
  const parts = []; let size = 0;
  for await (const part of req) { size += part.length; if (size > most) throw new Problem(413, 'too_large', 'That file is too big. Photos can be up to 5 MB.'); parts.push(part); }
  return Buffer.concat(parts);
}
// EXAMPLE is only set by the copy with example people. There, others have pages too, which the real Contacts can't do yet.
const ALLOWED = new RegExp(`^/v1/(me|lookup|contacts|relationships|settings|photos|messages|conversations|notifications/subscription${env.EXAMPLE ? '|pages' : ''})(/[A-Za-z0-9:%_-]+)?$`);
async function ask(sid, route, method = 'GET', sent = {}, body) {
  const call = async (fresh) => {
    const headers = { authorization: `Bearer ${await access(sid, fresh)}` };
    for (const h of ['content-type', 'idempotency-key']) if (sent[h]) headers[h] = sent[h];
    try { return await fetch(CONTACTS_API + route, { method, headers, body, signal: AbortSignal.timeout(30_000) }); }
    catch { throw new Problem(502, 'contacts_unavailable', 'Contacts isn’t answering. Check your connection.'); }
  };
  const r = await call(false);
  if (r.status !== 401) return r;
  await r.arrayBuffer(); return call(true);
}
async function contacts(req, res, url) {
  if (!ALLOWED.test(url.pathname)) throw new Problem(404, 'not_found', 'There is nothing at this address.');
  const sid = sidOf(req); if (!sid) throw signedOut();
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await read(req, 6 * 1024 * 1024);
  const r = await ask(sid, url.pathname + url.search, req.method, req.headers, body);
  const out = { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': url.pathname.startsWith('/v1/photos/') && r.ok ? 'private, max-age=86400' : 'no-store' };
  if (r.headers.get('retry-after')) out['retry-after'] = r.headers.get('retry-after');
  const answer = Buffer.from(await r.arrayBuffer());
  res.writeHead(r.status, out); res.end(answer);
}

/* ---------- Groups, reminders and your page, kept here ---------- */
// Whose they are: Contacts is asked once per sign-in.
async function owner(sid) {
  const s = sessions[sid];
  if (!s.uuid) { const r = await ask(sid, '/v1/me'), a = (await r.json().catch(() => ({}))).account; if (!r.ok || !a?.uuid) throw r.status === 401 ? signedOut() : new Problem(502, 'contacts_unavailable', 'Contacts isn’t answering. Try again in a moment.'); s.uuid = a.uuid; save(); }
  return s.uuid;
}
// A notice from Windows itself, so a reminder is seen while the page is closed. The words travel apart from the script.
const NOTICE = `$n = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$x = New-Object Windows.Data.Xml.Dom.XmlDocument; $x.LoadXml('<toast activationType="protocol"><visual><binding template="ToastGeneric"><text/><text/></binding></visual></toast>')
$x.DocumentElement.SetAttribute('launch', $env:NOTICE_LINK); $t = $x.GetElementsByTagName('text'); $t.Item(0).InnerText = $env:NOTICE_TITLE; $t.Item(1).InnerText = $env:NOTICE_TEXT
$n::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($x))`;
const ring = process.platform === 'win32' && !env.EXAMPLE && ((title, words) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', NOTICE], { env: { ...env, NOTICE_TITLE: title, NOTICE_TEXT: words, NOTICE_LINK: `${SELF}/#reminders` }, stdio: 'ignore', windowsHide: true });
  p.on('error', (e) => console.error(`Windows did not show the reminder: ${e.message}`));
});
const sidFor = (uuid) => Object.keys(sessions).filter((k) => sessions[k].uuid === uuid).sort((a, b) => sessions[b].at - sessions[a].at)[0];
const own = mine({ dir: DATA, ring, send: async (uuid, to, words, key) => {
  const sid = sidFor(uuid); if (!sid) throw signedOut();
  const r = await ask(sid, '/v1/messages', 'POST', { 'content-type': 'application/json', 'idempotency-key': key }, JSON.stringify({ to, body: words }));
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || `Contacts answered ${r.status}.`);
} });
setInterval(() => own.tick(new Set(Object.values(sessions).map((s) => s.uuid).filter(Boolean))).catch((e) => console.error(e)), env.EXAMPLE ? 1000 : 5000);
async function kept(req, res, key) {
  const sid = sidOf(req); if (!sid) throw signedOut();
  const uuid = await owner(sid);
  try {
    if (req.method === 'GET' && !key) return json(res, 200, own.all(uuid));
    if (req.method === 'PUT') return json(res, 200, { value: own.put(uuid, key, JSON.parse(await read(req, 200_000))) });
    if (req.method === 'DELETE') { own.drop(uuid, key); return json(res, 200, { ok: true }); }
    if (req.method === 'POST' && key.endsWith('/send')) { await own.late(uuid, key.slice(0, -5)); return json(res, 200, { ok: true }); }
  } catch (e) { if (e instanceof own.Wrong || e instanceof SyntaxError) throw new Problem(422, 'not_valid', e instanceof SyntaxError ? 'That can’t be saved.' : e.message); throw e; }
  throw new Problem(405, 'not_allowed', 'That can’t be done here.');
}

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2' };
function file(res, name) {
  const f = path.join(ROOT, 'public', path.normalize(name === '/' ? '/index.html' : name));
  if (!f.startsWith(path.join(ROOT, 'public') + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Problem(404, 'not_found', 'There is nothing at this address.');
  res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, SELF);
    if (req.headers.host === `localhost:${PORT}`) return go(res, SELF + url.pathname + url.search);
    // A page elsewhere must not reach this through a name of its own, or make changes from outside.
    if (req.headers.host !== HOST) throw new Problem(421, 'wrong_host', `Open ${SELF}`);
    const inside = url.pathname.startsWith('/v1/') || url.pathname.startsWith('/api/'), site = req.headers['sec-fetch-site'];
    if (inside && ((site && site !== 'same-origin') || (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== SELF))) throw new Problem(403, 'wrong_origin', 'Only the Contacts page can do this.');
    if (url.pathname.startsWith('/v1/')) return await contacts(req, res, url);
    if (url.pathname === '/api/session') return json(res, 200, { ready: !!INTERFACE, signedIn: !!sidOf(req), example: !!env.EXAMPLE });
    if (/^\/api\/mine(\/|$)/.test(url.pathname)) return await kept(req, res, url.pathname.slice(10));
    if (url.pathname === '/api/signout' && req.method === 'POST') return await signOut(req, res);
    if (req.method !== 'GET') throw new Problem(405, 'not_allowed', 'That can’t be done here.');
    if (url.pathname === '/auth/start') return start(res);
    if (url.pathname === '/auth/callback') return await callback(req, res, url.searchParams);
    file(res, url.pathname);
  } catch (e) {
    if (!(e instanceof Problem)) console.error(e);
    if (res.headersSent) return res.end();
    json(res, e.status || 500, { error: { code: e.code || 'internal', message: e instanceof Problem ? e.message : 'Something went wrong here.' } });
  }
});
// "Open Contacts.cmd" starts this with --open. If it is already running, only the browser opens.
const show = () => process.argv.includes('--open') && spawn('explorer.exe', [SELF], { detached: true, stdio: 'ignore' }).unref();
server.on('error', (e) => { if (e.code !== 'EADDRINUSE') throw e; console.log(`Contacts is already running at ${SELF}`); show(); });
server.listen(PORT, '127.0.0.1', () => { console.log(`Contacts is at ${SELF}${INTERFACE ? '' : ' (no Interface ID in config.json yet)'}`); show(); });
