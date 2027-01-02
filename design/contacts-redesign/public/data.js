// Everything the page knows, and the only place that talks to Contacts.
// S.people is what the page shows and changes at once. `truth` is what Contacts last said. push() saves the difference,
// and puts the page back when Contacts refuses, so nothing ever looks saved when it isn't.
// S.mine is what this computer keeps for you: groups (g-…), reminders (r-…) and your page.
const S = { me: null, example: false, people: {}, mine: {}, pages: {}, unknown: 'notify', timezone: '', list: 'people', kind: 'all', q: '', drafts: {} };
const truth = {}, missing = {}, Data = {};
{
  const FIELDS = ['name', 'note', 'phone', 'email', 'photo', 'bday', 'trust', 'reach'], NAMES = { name: 'Name', note: 'Note', phone: 'Phone', email: 'Email', photo: 'Photo', bday: 'Birthday', trust: 'Trust', reach: 'Notifications' };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), pick = (p) => Object.fromEntries(FIELDS.map((f) => [f, p[f]]));
  let writes = 0, stamp = 0;                         // a list asked for before a save may be older than it, and is dropped

  class Failed extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
  async function api(path, method = 'GET', body, key) {
    let r;
    try { r = await fetch(path, { method, headers: { ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': key } : {}) }, body: body instanceof FormData ? body : body && JSON.stringify(body) }); }
    catch { throw new Failed(0, 'offline', 'Contacts isn’t running on this computer. Open it, then try again.'); }
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    if (r.status === 401) Data.signedOut();
    throw new Failed(r.status, data.error?.code || 'failed', data.error?.message || `Contacts answered ${r.status}. Try again.`);
  }
  async function every(path) {
    const items = [];
    for (;;) { const r = await api(`${path}?limit=200&offset=${items.length}`); items.push(...r.items); if (!r.items.length || items.length >= r.total) return items; }
  }

  /* ---------- What Contacts says, in the page's words ---------- */
  const reach = (x) => (x.blocked ? 'block' : x.muted ? 'quiet' : 'notify');
  const details = (c) => ({ name: c.name, note: c.note || '', phone: c.phone || '', email: c.email || '', photo: c.photo_id || null, bday: c.birthday_month ? [c.birthday_month, c.birthday_day, c.birthday_year || null] : null, trust: c.trust });
  const NONE = { name: null, note: '', phone: '', email: '', photo: null, bday: null, trust: 0 };
  const line = (m) => ({ id: m.id, t: m.created_at * 1000, body: m.body, me: m.sender === S.me.uuid, read: !!m.read_at });
  // Beetle's pictures moved from beetles. to beetle.; the old address only sends you on, and can't be read for centring.
  const picture = (u) => (/^https:/.test(u || '') ? u.replace('https://beetles.teamofsilicons.com/', 'https://beetle.teamofsilicons.com/') : '');
  function person(a) {
    const k = a.uuid, p = S.people[k] ||= { ...NONE, reach: 'notify', last: null, un: 0, msgs: [], out: [], loaded: false, more: false, why: '' };
    truth[k] ||= pick(p);
    if (a.custodian !== undefined) { p.by = a.custodian?.uuid ? { uuid: a.custodian.uuid, id: a.custodian.id || a.custodian.uuid } : null; p.asked = Date.now(); }
    else if (p.by === undefined && a.kind === 'silicon') p.by = known()[k];
    return Object.assign(p, { id: a.id || k, real: a.display_name || a.id || k, pfp: picture(a.pfp_url), si: a.kind === 'silicon' });
  }
  // Lists don't say who a Silicon's custodian is, only looking up that one Silicon does. So each is asked about once an
  // hour, a few at a time, and remembered on this computer so the list doesn't jump about when the page opens.
  const shelf = () => `contacts:custodians:${S.me.uuid}`;
  let books = null, asking = false;
  const known = () => { if (!books) try { books = JSON.parse(localStorage.getItem(shelf()) || '{}'); } catch { books = {}; } return books; };
  Data.custodians = async () => {
    if (asking) return;
    asking = true;
    const line = Object.entries(S.people).filter(([, p]) => p.si && !(p.asked > Date.now() - 3_600_000)).map(([k]) => k), was = JSON.stringify(line.map((k) => S.people[k].by));
    const one = async () => { for (let k; (k = line.shift());) { const p = S.people[k]; ids.push(k); try { person(await api(`/v1/lookup?q=${encodeURIComponent(k)}`)); p.asked = Date.now(); } catch { p.asked = Date.now() - 3_540_000; } } }, ids = [];
    try { if (line.length) await Promise.all([one(), one(), one(), one()]); } finally { asking = false; }
    if (!ids.length) return;
    try { books = Object.fromEntries(Object.entries(S.people).filter(([, p]) => p.si && p.by).map(([k, p]) => [k, p.by])); localStorage.setItem(shelf(), JSON.stringify(books)); } catch {}
    if (JSON.stringify(ids.map((k) => S.people[k].by)) !== was) Data.changed();
  };
  // Takes news from Contacts, but never over something being changed right now.
  function take(k, news) { for (const f of Object.keys(news)) { if (same(S.people[k][f], truth[k][f])) S.people[k][f] = news[f]; truth[k][f] = news[f]; } }

  Data.loadPeople = async () => {
    const at = stamp, [cs, rs, set] = await Promise.all([every('/v1/contacts'), api('/v1/relationships'), api('/v1/settings')]);
    if (at !== stamp || writes) return;
    const limits = new Map(rs.items.map((r) => [r.uuid, r])), seen = new Set();
    for (const c of cs) { person(c.account); take(c.uuid, { ...details(c), reach: reach(c) }); seen.add(c.uuid); }
    for (const r of rs.items) { person(r.account); if (!seen.has(r.uuid)) take(r.uuid, { ...NONE, reach: reach(r) }); seen.add(r.uuid); }
    for (const k of Object.keys(S.people)) if (!seen.has(k)) take(k, { ...NONE, reach: limits.has(k) ? reach(limits.get(k)) : 'notify' });
    const unknown = set.block_unknown ? 'refuse' : set.mute_unknown ? 'quiet' : 'notify';
    if (S.unknown === truth.unknown || !truth.unknown) S.unknown = unknown;
    truth.unknown = unknown; S.timezone = set.timezone;
  };
  Data.loadTalks = async () => {
    const at = stamp, talks = await every('/v1/conversations');
    if (at !== stamp) return;
    const seen = new Set();
    for (const c of talks) { const p = person(c.peer); seen.add(c.peer.uuid); p.un = c.unread; p.last = { ...line(c.message) }; }
    for (const [k, p] of Object.entries(S.people)) if (!seen.has(k)) { p.un = 0; p.last = null; }
  };
  Data.loadThread = async (k, older) => {
    const p = S.people[k], offset = older ? p.msgs.length : 0;
    try {
      const r = await api(`/v1/messages?peer=${encodeURIComponent(k)}&limit=50&offset=${offset}`), all = new Map();
      const got = r.items.map(line).reverse(), first = got[0]?.t ?? Infinity;
      // The newest page replaces what it covers, so messages deleted elsewhere go. Earlier ones stay.
      const kept = older ? p.msgs : r.items.length >= r.total ? [] : p.msgs.filter((m) => m.t < first);
      for (const m of older ? [...got, ...kept] : [...kept, ...got]) all.set(m.id, m);
      p.msgs = [...all.values()]; p.more = p.msgs.length < r.total; p.loaded = true; p.why = '';
    } catch (e) { p.why = e.message; p.loaded = true; }
  };
  Data.find = async (id) => {
    id = id.trim(); if (/^(c|si):/i.test(id)) id = id.toLowerCase();
    if (id === S.me.id || id === S.me.uuid) return { me: true };
    const have = Object.entries(S.people).find(([k, p]) => k === id || p.id === id);
    if (have) return { k: have[0] };
    if (missing[id] > Date.now() - 30_000) return {};
    try { const a = await api(`/v1/lookup?q=${encodeURIComponent(id)}`); if (a.uuid === S.me.uuid) return { me: true }; person(a); return { k: a.uuid }; }
    catch (e) { if (e.status === 404 || e.status === 422) { missing[id] = Date.now(); return {}; } throw e; }
  };
  // Contacts has no search in messages, so the latest thousand are looked through here.
  let said = null, saidAt = 0;
  Data.said = async () => {
    if (said && saidAt > Date.now() - 60_000) return said;
    const all = []; let total = 1;
    while (all.length < Math.min(total, 1000)) { const r = await api(`/v1/messages?box=all&limit=200&offset=${all.length}`); if (!r.items.length) break; total = r.total; all.push(...r.items); }
    said = all.map((m) => ({ k: m.sender === S.me.uuid ? m.recipient : m.sender, ...line(m) })); saidAt = Date.now();
    return said;
  };

  /* ---------- Groups, reminders and your page ---------- */
  const had = {}, J = JSON.stringify;                // each as this computer last kept it
  const copy = (v) => (v === undefined ? undefined : JSON.parse(J(v))), set = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };
  Data.loadMine = async () => {
    const at = stamp, { items } = await api('/api/mine'); if (at !== stamp || writes) return;
    for (const k of new Set([...Object.keys(had), ...Object.keys(items)])) { if (J(S.mine[k]) === had[k]) set(S.mine, k, items[k]); set(had, k, J(items[k])); }
  };
  async function pushMine(k) {
    if (busy.has(k)) return;
    busy.add(k); writes++; let failed = '', redo = null;
    try { while (J(S.mine[k]) !== had[k]) { const want = copy(S.mine[k]); if (want === undefined) { await api(`/api/mine/${k}`, 'DELETE'); delete had[k]; } else { const { value } = await api(`/api/mine/${k}`, 'PUT', want); had[k] = J(value); if (J(S.mine[k]) === J(want)) S.mine[k] = value; } } }
    catch (e) { const now = copy(S.mine[k]); redo = () => set(S.mine, k, now); set(S.mine, k, had[k] && JSON.parse(had[k])); failed = `Not saved. ${e.message}`; }
    finally { busy.delete(k); writes--; stamp++; }
    Data.changed(failed, redo);
  }
  Data.late = async (id) => { await api(`/api/mine/${id}/send`, 'POST'); stamp++; await Data.loadMine(); };
  // Someone else's page, already cut down to what they let you see. Only the example people have one so far.
  Data.page = async (k) => { if (!S.example || S.pages[k]) return; S.pages[k] = {}; try { S.pages[k] = (await api(`/v1/pages/${k}`)).page || {}; Data.changed(); } catch { delete S.pages[k]; } };

  /* ---------- Saving ---------- */
  const busy = new Set();
  async function push(k) {
    if (busy.has(k)) return;
    busy.add(k); writes++;
    let failed = '', redo = null;
    try {
      for (;;) {
        const want = pick(S.people[k]), have = truth[k], diff = FIELDS.filter((f) => !same(want[f], have[f]));
        if (!diff.length) break;
        try {
          if (diff.some((f) => f !== 'reach')) {
            if (want.name === null) { await api(`/v1/contacts/${k}`, 'DELETE').catch((e) => { if (e.code !== 'contact_not_found') throw e; }); Object.assign(have, { ...NONE, reach: have.reach }); }
            else {
              // A save replaces everything, so start from what is there now: another app may have changed it.
              const now = have.name === null ? NONE : details(await api(`/v1/contacts/${k}`)), next = { ...now };
              for (const f of diff) if (f !== 'reach') next[f] = want[f];
              const body = { name: next.name, note: next.note, phone: next.phone, email: next.email, photo_id: next.photo, birthday_month: next.bday?.[0] ?? null, birthday_day: next.bday?.[1] ?? null, birthday_year: next.bday?.[2] ?? null, trust: next.trust };
              const c = await (have.name === null ? api('/v1/contacts', 'POST', { id: k, ...body }) : api(`/v1/contacts/${k}`, 'PUT', body)), got = details(c);
              for (const f of Object.keys(got)) { if (same(S.people[k][f], want[f])) S.people[k][f] = got[f]; have[f] = got[f]; }
            }
          }
          if (diff.includes('reach')) { await api(`/v1/relationships/${k}`, 'PUT', { muted: want.reach === 'quiet', blocked: want.reach === 'block' }); have.reach = want.reach; }
        } catch (e) { failed = `${NAMES[diff[0]]} not saved. ${e.message}`; const now = pick(S.people[k]); redo = Object.fromEntries(FIELDS.filter((f) => !same(now[f], have[f])).map((f) => [f, now[f]])); for (const f of Object.keys(redo)) S.people[k][f] = have[f]; break; }
      }
    } finally { busy.delete(k); writes--; stamp++; }
    // What was typed is kept, so trying again doesn't mean typing it again.
    Data.changed(failed, redo && (() => Object.assign(S.people[k], redo)));
  }
  async function pushUnknown() {
    if (busy.has('unknown')) return;
    busy.add('unknown'); writes++; let failed = '';
    try { while (S.unknown !== truth.unknown) { const v = S.unknown; await api('/v1/settings', 'PATCH', { mute_unknown: v === 'quiet', block_unknown: v === 'refuse' }); truth.unknown = v; } }
    catch (e) { S.unknown = truth.unknown; failed = `Setting not saved. ${e.message}`; }
    finally { busy.delete('unknown'); writes--; stamp++; }
    Data.changed(failed);
  }
  Data.save = () => {
    for (const k of Object.keys(S.people)) if (!busy.has(k) && FIELDS.some((f) => !same(S.people[k][f], truth[k][f]))) push(k);
    if (truth.unknown && S.unknown !== truth.unknown) pushUnknown();
    for (const k of new Set([...Object.keys(S.mine), ...Object.keys(had)])) if (J(S.mine[k]) !== had[k]) pushMine(k);
  };
  Data.saving = () => writes > 0;
  Data.snap = () => JSON.stringify([Object.fromEntries(Object.entries(S.people).map(([k, p]) => [k, pick(p)])), S.unknown, S.mine]);
  // Undo takes back only what that one change touched, so news that came since stays.
  Data.back = (was, now) => { const [a, u, m] = JSON.parse(was), [b, w, n] = JSON.parse(now); for (const k of Object.keys(b)) if (a[k]) for (const f of FIELDS) if (!same(a[k][f], b[k][f])) S.people[k][f] = a[k][f]; if (u !== w) S.unknown = u; for (const k of new Set([...Object.keys(m), ...Object.keys(n)])) if (J(m[k]) !== J(n[k])) set(S.mine, k, m[k]); };
  Data.photo = async (file) => { const body = new FormData(); body.append('photo', file); return (await api('/v1/photos', 'POST', body)).id; };

  /* ---------- Messages ---------- */
  const box = () => `contacts:unsent:${S.me.uuid}`;
  const keep = () => { try { sessionStorage.setItem(box(), JSON.stringify(Object.entries(S.people).flatMap(([k, p]) => p.out.map((o) => ({ k, ...o }))))); } catch {} };
  Data.unsent = async () => { let list = []; try { list = JSON.parse(sessionStorage.getItem(box()) || '[]'); } catch {} for (const { k, ...o } of list) { if (!S.people[k]) await Data.find(k).catch(() => {}); S.people[k]?.out.push({ ...o, state: 'failed', why: o.why || 'Delivery not confirmed. Trying again won’t send it twice.' }); } };
  // The key goes with the words for good: the same message tried again is never sent twice.
  // One of many: the lists are read again once, after the last.
  Data.send = async (k, o, many) => {
    const p = S.people[k];
    if (!p.out.includes(o)) p.out.push(o);
    o.state = 'sending'; o.why = ''; keep(); Data.changed();
    try { await api('/v1/messages', 'POST', { to: k, body: o.body }, o.key); p.out = p.out.filter((x) => x !== o); said = null; if (!many) await Promise.all([Data.loadThread(k), Data.loadTalks().catch(() => {})]); }
    catch (e) { o.state = 'failed'; o.why = e.status >= 400 && e.status < 500 ? `Not sent. ${e.message}` : 'Delivery not confirmed. Trying again won’t send it twice.'; }
    keep(); if (!many) Data.changed();
    return o.state !== 'failed';
  };
  Data.sendAll = async (ks, body) => {
    const line = [...ks]; let ok = 0;
    const one = async () => { for (let k; (k = line.shift());) if (await Data.send(k, { key: crypto.randomUUID(), body, state: 'sending', why: '' }, true)) ok++; };
    await Promise.all([one(), one(), one()]); await Data.loadTalks().catch(() => {}); Data.changed(); return ok;
  };
  Data.drop = (k, key) => { const p = S.people[k]; p.out = p.out.filter((o) => o.key !== key); keep(); };
  const told = new Set();
  Data.read = async (k) => {
    const p = S.people[k], ids = p.msgs.filter((m) => !m.me && !m.read && !told.has(m.id)).map((m) => m.id);
    if (!ids.length) return;
    ids.forEach((id) => told.add(id));
    try { await api('/v1/messages/read', 'POST', { ids }); stamp++; p.msgs.forEach((m) => { if (ids.includes(m.id)) m.read = true; }); p.un = Math.max(0, p.un - ids.length); Data.changed(); }
    catch { ids.forEach((id) => told.delete(id)); }
  };
  Data.readAll = async () => { await api('/v1/messages/read', 'POST', { all: true }); stamp++; for (const p of Object.values(S.people)) { p.un = 0; p.msgs.forEach((m) => { if (!m.me) m.read = true; }); } };
  Data.remove = async (k, id) => { await api(`/v1/messages/${id}`, 'DELETE'); stamp++; said = null; S.people[k].msgs = S.people[k].msgs.filter((m) => m.id !== id); await Data.loadTalks().catch(() => {}); };
  Data.tings = () => api('/v1/notifications/subscription', 'POST');

  /* ---------- Coming and going ---------- */
  Data.session = () => api('/api/session');
  Data.start = async () => { S.me = (await api('/v1/me')).account; await Promise.all([Data.loadPeople(), Data.loadTalks(), Data.loadMine()]); await Data.unsent(); };
  Data.leave = async () => { try { sessionStorage.removeItem(box()); localStorage.removeItem(shelf()); } catch {} await api('/api/signout', 'POST'); };
}
