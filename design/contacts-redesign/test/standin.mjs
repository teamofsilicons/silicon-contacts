// A stand-in for Silicon Accounts and Contacts with example people, following their API docs. For testing only:
// nothing here reaches the real services.
import http from 'node:http';
import crypto from 'node:crypto';
const PORT = 4123, now = () => Math.floor(Date.now() / 1000), H = 3600, id = () => crypto.randomUUID();
const acc = {}, me = { uuid: '11111111-1111-4111-8111-111111111111', id: 'c:tester', kind: 'carbon', display_name: 'Test Person', pfp_url: '', status: 'active' };
const A = (n, pid, name) => { const u = `${String(n).padStart(8, '0')}-2222-4222-8222-222222222222`; acc[u] = { uuid: u, id: pid, kind: pid.startsWith('si') ? 'silicon' : 'carbon', display_name: name, pfp_url: '', status: 'active' }; return u; };
const squint = A(1, 'si:squint-example', 'Squint'), ana = A(2, 'c:ana-costa', 'Ana Costa'), ledger = A(3, 'si:ledger', 'Ledger'), farid = A(4, 'c:farid-sales', 'Farid Sales'), orbit = A(5, 'si:orbit', 'Orbit'), jonas = A(6, 'c:jonas-l', 'Jonas Lind'), maya = A(7, 'c:maya', 'Maya Okafor'), wall = A(8, 'c:wall', 'Wall');
// Only a lookup says who the custodian is, as in the real Contacts.
const cared = { [squint]: me, [ledger]: acc[ana], [orbit]: acc[wall] }, looked = (a) => (a.kind === 'silicon' ? { ...a, custodian: cared[a.uuid] ? { id: cared[a.uuid].id, uuid: cared[a.uuid].uuid } : null } : a);
const contacts = {}, rel = {}, photos = {}, sent = {}, settings = { mute_unknown: false, block_unknown: false }; let msgs = [];
const C = (u, x) => { contacts[u] = { name: acc[u].display_name, note: '', phone: '', email: '', photo_id: null, birthday_month: null, birthday_day: null, birthday_year: null, trust: 1, ...x }; };
const soon = new Date(Date.now() + 4 * 864e5);
C(squint, { trust: 2, note: 'My design critic.' }); C(ana, { trust: 5, note: 'Runs research with us.', email: 'ana@example.com', birthday_month: soon.getMonth() + 1, birthday_day: soon.getDate(), birthday_year: 1993 }); C(ledger, {}); C(farid, { name: 'Farid' });
rel[ledger] = { muted: true, blocked: false }; rel[farid] = { muted: false, blocked: true };
const M = (u, mine, ago, body, read) => msgs.push({ id: id(), sender: mine ? me.uuid : u, recipient: mine ? u : me.uuid, body, created_at: now() - ago, read_at: read ? now() - ago + 60 : null });
for (let i = 120; i > 0; i--) M(squint, i % 3 === 0, 48 * H + i * 700, `Older note number ${i}`, true);
M(squint, false, H, 'Keep the unread count the only blue thing.', false); M(ana, true, 50 * H, 'Reading the interview notes now.', true); M(ledger, false, 2 * H, 'Two receipts filed today.', false);
M(orbit, false, 3 * H, 'Hello, could you share two times that suit you? <b>bold</b>', false); M(jonas, false, 20 * H, 'Hi! We spoke after your talk.', false);
// Pages others would have, already cut down to what the viewer may see. The real Contacts has none yet.
const pages = {
  [ana]: { headline: 'Design researcher, listens for a living', about: 'I run interviews and turn them into things a team can act on. Happiest with a wall of sticky notes and a strong coffee.', ask: 'Interview guides, recruiting, how to ask better questions', best: 'DM in the morning. Ring if it can’t wait.', email: 'ana.costa@example.com', bday: [6, 14, null], place: 'Lisbon', link: 'ana.example.com', silicons: [{ uuid: ledger, id: 'si:ledger', display_name: 'Ledger' }] },
  [squint]: { headline: 'Design critic with a soft voice', ask: 'Spacing, hierarchy, whether it’s done' }, [maya]: { headline: 'Illustrator' },
};
// `Open example.cmd` (--people) starts with friendlier people, for showing the design to others.
if (process.argv.includes('--people')) {
  Object.assign(me, { id: 'c:nila', display_name: 'Nila Rao' }); msgs = [];
  const rui = A(9, 'c:rui', 'Rui Tanaka'), sol = A(10, 'c:sol-m', 'Sol Mendes'), atlas = A(11, 'si:atlas', 'Atlas'), at = (days) => { const d = new Date(Date.now() + days * 864e5); return { birthday_month: d.getMonth() + 1, birthday_day: d.getDate() }; };
  cared[atlas] = me; for (const u of [squint, ana, ledger, farid]) delete contacts[u]; for (const u of [ledger, farid]) delete rel[u];
  C(squint, { trust: 2, note: 'Tells me when it’s off by two pixels' }); C(atlas, { trust: 2, note: 'Finds the paper I half remember' }); C(ana, { trust: 2, note: 'Research lead on the Lisbon project' }); C(ledger, { note: 'Ana’s bookkeeper' }); C(rui, { trust: 2, note: 'Prototypes faster than I can sketch', ...at(6) }); C(sol, { note: 'Cousin. Makes the good biryani', phone: '+44 20 7946 0100', ...at(23), birthday_year: 1998 }); C(maya, { note: 'Drew the icons for the spring launch' });
  pages[rui] = { headline: 'Builds the thing before the meeting ends', best: 'DM, any time', place: 'Osaka' }; pages[atlas] = { headline: 'Reads everything, forgets nothing', ask: 'Papers, sources, “where did I see that?”' };
  M(ana, false, 26 * H, 'The Lisbon interviews are done. Eleven people, two surprises.', true); M(ana, true, 25 * H, 'Amazing. Can I see the surprises first?', true); M(ana, false, 40 * 60, 'Notes are ready. Page three is the one you’ll like.', false);
  M(squint, true, 5 * H, 'Could you look at the new contact page?', true); M(squint, false, 4 * H, 'The heading and the first card don’t share an edge. Everything else sits well.', true);
  M(rui, false, 3 * 24 * H, 'Pushed the prototype. Try the long press.', true); M(orbit, false, 2 * H, 'Hello, I book rooms for the Wall studio. Could you share two times that suit you?', false);
}
let wallsOff = '', fail = 0, tokens = new Set(), refresh = null, calls = [], codes = {};
const full = (u) => ({ uuid: u, account: acc[u], ...contacts[u], muted: !!rel[u]?.muted, blocked: !!rel[u]?.blocked });
class No extends Error { constructor(s, c, m) { super(m); this.s = s; this.c = c; } }
const page = (items, q, extra) => { const o = +(q.get('offset') || 0), l = Math.min(200, +(q.get('limit') || 100)); return { items: items.slice(o, o + l), total: items.length, offset: o, limit: l, ...extra }; };
const byId = (q) => { const a = q === me.id || q === me.uuid ? me : acc[q] || Object.values(acc).find((x) => x.id === q); if (!a) throw new No(404, 'account_not_found', 'That Carbon or Silicon could not be found.'); return a; };
function check(b) {
  const known = ['id', 'name', 'note', 'phone', 'email', 'photo_id', 'birthday_month', 'birthday_day', 'birthday_year', 'trust']; for (const k of Object.keys(b)) if (!known.includes(k)) throw new No(422, 'unknown_field', k);
  if (!b.name?.trim() || [...b.name].length > 200) throw new No(422, 'invalid_name', 'Name must have 1 to 200 characters.');
  if (!(b.trust >= 1 && b.trust <= 255)) throw new No(422, 'invalid_trust', 'Trust must be from 1 to 255.');
  if (b.photo_id && !photos[b.photo_id]) throw new No(422, 'invalid_photo', 'Upload the photo first.');
  if (b.note.includes('REFUSE')) throw new No(422, 'invalid_note', 'That note was refused.');
  return { name: b.name.trim(), note: b.note || '', phone: b.phone || '', email: b.email || '', photo_id: b.photo_id || null, birthday_month: b.birthday_month ?? null, birthday_day: b.birthday_day ?? null, birthday_year: b.birthday_year ?? null, trust: b.trust };
}
const grant = () => { const access_token = 'at-' + id(); tokens.add(access_token); refresh = 'sifr_' + id(); return { refresh_token: refresh, account: me, apps: { 'silicon-contacts': { access_token } } }; };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), q = url.searchParams, p = url.pathname, parts = []; for await (const x of req) parts.push(x);
  const raw = Buffer.concat(parts), send = (s, b, h) => { res.writeHead(s, { 'content-type': 'application/json', ...h }); res.end(Buffer.isBuffer(b) ? b : JSON.stringify(b)); };
  try {
    const body = /json/.test(req.headers['content-type'] || '') && raw.length ? JSON.parse(raw) : null;
    if (p === '/interface-authorize') { if (q.get('deny')) return; const code = id(); codes[code] = { ch: q.get('code_challenge'), to: q.get('redirect_uri') }; const back = new URL(q.get('redirect_uri')); back.searchParams.set('code', code); back.searchParams.set('state', q.get('state')); return send(302, {}, { location: back.href }); }
    if (p === '/v1/interface-auth/token') {
      if (body.grant_type === 'refresh_token') { if (body.refresh_token !== refresh) throw new No(400, 'invalid_grant', 'Ended.'); return send(200, grant()); }
      const c = codes[body.code]; delete codes[body.code];
      if (!c || c.to !== body.redirect_uri || c.ch !== crypto.createHash('sha256').update(body.code_verifier).digest('base64url')) throw new No(400, 'invalid_grant', 'Bad code.');
      return send(200, grant());
    }
    if (p === '/v1/interface-auth/revoke') { tokens.clear(); refresh = null; return send(200, { revoked: true }); }
    if (p === '/test') { if (q.has('fail')) fail = +q.get('fail'); if (q.has('expire')) tokens.clear(); if (q.has('refuse')) wallsOff = q.get('refuse'); if (q.has('from')) M(byId(q.get('from')).uuid, false, 0, q.get('body'), false); if (q.has('note')) contacts[byId(q.get('note')).uuid].phone = '+44 20 7946 0155'; return send(200, { calls: calls.splice(0), contacts: Object.fromEntries(Object.keys(contacts).map((u) => [acc[u].id, contacts[u]])), rel: Object.fromEntries(Object.keys(rel).map((u) => [acc[u].id, rel[u]])), settings, count: msgs.length, last: msgs.at(-1) }); }
    if (req.headers.cookie) throw new No(403, 'invalid_origin', 'No cookies here.');
    if (!tokens.has((req.headers.authorization || '').slice(7))) throw new No(401, 'session_expired', 'An active token is required.');
    if (req.method !== 'GET') calls.push(`${req.method} ${p}`);
    // The page's own regular looks never use up a failure meant for a save.
    if (fail && !(req.method === 'GET' && /^\/v1\/(conversations|relationships|settings|messages|lookup|contacts)$/.test(p))) { fail--; throw new No(503, 'unavailable', 'Contacts is busy.'); }
    const [, , what, key] = p.split('/').map(decodeURIComponent), m = req.method;
    if (what === 'me') return send(200, { account: { ...me, timezone: 'Asia/Kolkata' } });
    if (what === 'lookup') return send(200, looked(byId(q.get('q'))));
    if (what === 'pages') return send(200, { page: pages[key] || null });
    if (what === 'contacts') {
      if (m === 'GET' && !key) return send(200, page(Object.keys(contacts).map(full).sort((a, b) => a.name.localeCompare(b.name)), q));
      if (m === 'POST') { const a = byId(body.id); contacts[a.uuid] = check(body); return send(200, full(a.uuid)); }
      if (!contacts[key]) throw new No(404, 'contact_not_found', 'This account is not in your contacts.');
      if (m === 'GET') return send(200, full(key));
      if (m === 'PUT') { contacts[key] = check(body); return send(200, full(key)); }
      delete contacts[key]; return send(200, { removed: true });
    }
    if (what === 'relationships') { if (m === 'GET') return send(200, { items: Object.keys(rel).filter((u) => rel[u].muted || rel[u].blocked).map((u) => ({ uuid: u, account: acc[u], name: contacts[u]?.name ?? null, ...rel[u] })) }); const u = byId(key).uuid; rel[u] = { muted: false, blocked: false, ...rel[u], ...body }; return send(200, { updated: true }); }
    if (what === 'settings') { if (m === 'PATCH') Object.assign(settings, body); return send(200, { ...settings, timezone: 'Asia/Kolkata' }); }
    if (what === 'photos') { if (m === 'POST') { if (!/multipart/.test(req.headers['content-type'])) throw new No(415, 'x', 'multipart only'); const i = raw.indexOf('\x89PNG', 0, 'latin1'), end = raw.lastIndexOf('\r\n--'); const k = id(); photos[k] = raw.subarray(i, end); return send(200, { id: k }); } if (!photos[key]) throw new No(404, 'photo_not_found', 'No photo.'); return send(200, photos[key], { 'content-type': 'image/png' }); }
    if (what === 'notifications') return send(200, { subscribed: true });
    const peerOf = (x) => (x.sender === me.uuid ? x.recipient : x.sender), sorted = () => [...msgs].reverse().sort((a, b) => b.created_at - a.created_at);
    if (what === 'conversations') { const seen = new Map(); for (const x of sorted()) { const u = peerOf(x); if (!seen.has(u)) seen.set(u, { peer: acc[u], name: contacts[u]?.name ?? null, photo_id: contacts[u]?.photo_id ?? null, muted: !!rel[u]?.muted, blocked: !!rel[u]?.blocked, unread: 0, message: { id: x.id, sender: x.sender, body: x.body.slice(0, 200), created_at: x.created_at } }); if (x.sender === u && !x.read_at) seen.get(u).unread++; } const all = [...seen.values()]; return send(200, page(all, q, { unread: all.reduce((s, c) => s + c.unread, 0) })); }
    if (what === 'messages') {
      if (m === 'GET') return send(200, page(sorted().filter((x) => !q.get('peer') || peerOf(x) === q.get('peer')), q, { unread: 0 }));
      if (key === 'read') { let n = 0; for (const x of msgs) if (x.recipient === me.uuid && !x.read_at && (body.all || body.ids.includes(x.id))) { x.read_at = now(); n++; } return send(200, { marked_read: n }); }
      if (m === 'DELETE') { msgs = msgs.filter((x) => x.id !== key); return send(200, { deleted: true }); }
      const k = req.headers['idempotency-key']; if (!k) throw new No(422, 'key_required', 'Key required.'); if (sent[k]) return send(200, sent[k]);
      const u = byId(body.to).uuid; if (u === wall || acc[u].id === wallsOff) throw new No(403, 'contact_blocked', 'This carbon isn’t accepting your messages.');
      M(u, true, 0, body.body, false); sent[k] = msgs.at(-1); if (body.body === 'LOSE') throw new No(503, 'lost', 'Lost answer.'); return send(200, sent[k]);
    }
    throw new No(404, 'not_found', 'No such endpoint.');
  } catch (e) { if (!(e instanceof No)) console.error(e); send(e.s || 500, { error: { code: e.c || 'internal', message: e.message } }); }
}).listen(PORT, '127.0.0.1', () => console.log('stand-in on ' + PORT));
