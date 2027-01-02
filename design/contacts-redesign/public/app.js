{
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const I = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.300-4.300"/>', plus: '<path d="M5 12h14M12 5v14"/>',
  bell: '<path d="M10.300 21a2 2 0 0 0 3.400 0M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>',
  quiet: '<path d="M10.270 21a2 2 0 0 0 3.460 0M17 17H4a1 1 0 0 1-.740-1.670C4.590 13.960 6 12.500 6 8a6 6 0 0 1 .260-1.740M2 2l20 20M8.670 3.010A6 6 0 0 1 18 8c0 2.690.770 4.650 1.710 6.050"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.900 4.900 14.200 14.200"/>', back: '<path d="m15 18-6-6 6-6"/>', copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  pencil: '<path d="M21.170 6.810a1 1 0 0 0-3.980-3.990L3.840 16.170a2 2 0 0 0-.500.830l-1.320 4.350a.500.500 0 0 0 .620.620l4.350-1.320a2 2 0 0 0 .830-.500z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', up: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  gear: '<path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>', out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>', cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8M4 16s.500-1 2-1 2.500 2 4 2 2.500-2 4-2 2.500 2 4 2 2-1 2-1M2 21h20M12 7v4M12 3v.010"/>',
  shield: '<path d="M20 13c0 5-3.500 7.500-7.660 8.950a1 1 0 0 1-.670-.010C7.500 20.500 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.500-1.200 6.240-2.720a1.170 1.170 0 0 1 1.520 0C14.510 3.810 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  camera: '<path d="M14.500 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>', mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-10 6L2 7"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>', updown: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750"/>',
  phone: '<path d="M22 16.920v3a2 2 0 0 1-2.180 2 19.790 19.790 0 0 1-8.630-3.070 19.500 19.500 0 0 1-6-6 19.790 19.790 0 0 1-3.070-8.670A2 2 0 0 1 4.110 2h3a2 2 0 0 1 2 1.720 12.840 12.840 0 0 0 .7 2.810 2 2 0 0 1-.45 2.110L8.090 9.910a16 16 0 0 0 6 6l1.270-1.270a2 2 0 0 1 2.110-.45 12.840 12.840 0 0 0 2.810.7A2 2 0 0 1 22 16.920z"/>',
  alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3"/>', repeat: '<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.900a2 2 0 0 1-1.690-.9L9.600 3.900A2 2 0 0 0 7.930 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', check: '<path d="M20 6 9 17l-5-5"/>', down: '<path d="m6 9 6 6 6-6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.300 15.300 0 0 1 4 10 15.300 15.300 0 0 1-4 10 15.300 15.300 0 0 1-4-10 15.300 15.300 0 0 1 4-10z"/>', lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  eye: '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', meet: '<circle cx="7" cy="8" r="4"/><rect x="14" y="4" width="8" height="8" rx="2"/><path d="M2 20c.6-3 2.500-4.500 5-4.500s4.400 1.500 5 4.500M14.500 17.500h7M19 15l2.500 2.500L19 20"/>',
};
const ic = (n, z = 18) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

/* ---------- State ---------- */
const NOW = new Date();
let view = { page: 'home' }, opening = null, staying = false, menuFor = '', before = null, edit = null, undoTo = null, toastTimer;
const dlg = $('#dlg'), phone = matchMedia('(max-width:760px)'), touch = matchMedia('(pointer:coarse)');
const P = () => Object.entries(S.people).map(([k, p]) => ({ k, ...p }));
const get = (k) => P().find((p) => p.k === k);
const label = (p) => p.name || p.real, saved = (p) => p.name !== null;
const one = (k) => ({ k, ...S.people[k] }), isGroup = (k) => !!k && k.startsWith('g-');
// A Silicon's custodian is the one Carbon responsible for it. By your name for them if you saved them, else by their ID,
// never by the name they chose: anyone can choose any name.
const ours = (p) => p.si && !!p.by && p.by.uuid === S.me.uuid;
const custodian = (p) => { const c = S.people[p.by.uuid]; return c && saved(c) ? c.name : p.by.id; };
const kind = (p) => (!p.si ? 'Carbon' : ours(p) ? 'Your Silicon' : p.by ? `${custodian(p)}’s Silicon` : 'Silicon');
const last = (p) => p.last, unread = (p) => p.un;
// The inbox is for short notes to an ID. A longer back-and-forth happens in DM, one click away.
const DM = 'https://dm.teamofsilicons.com/c', inDM = (p) => `${DM}/${encodeURIComponent(p.id).replace(/%3A/gi, ':')}`;
const waiting = () => P().filter((p) => !saved(p) && p.reach === 'notify' && p.last && !(p.last.me && !p.un)).sort((a, b) => last(b).t - last(a).t);

/* ---------- Small parts ---------- */
// Your own photo for them, then their account picture, then initials.
// Some pictures of Silicons are drawings on a plain background that sit low or to one side. Where the drawing's weight is gets
// measured once per picture, and the picture is moved so it looks centred: a little past halfway from its outline to its weight. Photos, and pictures it can't read, stay as they are.
const centred = new Map();
const place = (c) => (c ? `transform:translate(${c.x}%,${c.y}%)` : '');
function centre(src) {
  if (centred.has(src)) return centred.get(src);
  centred.set(src, null);
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => {
    try {
      const n = 64, cv = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = cv.getContext('2d'); g.drawImage(im, 0, 0, n, n);
      const d = g.getImageData(0, 0, n, n).data, off = (x, y) => [0, 1, 2, 3].reduce((s, i) => s + Math.abs(d[(y * n + x) * 4 + i] - d[i]), 0) > 30;
      let w = 0, sx = 0, sy = 0, l = n, r = 0, t = n, b = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (off(x, y)) { if (!x || !y || x === n - 1 || y === n - 1) return; w++; sx += x + .5; sy += y + .5; l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
      if (!w) return;
      // Never so far that the drawing comes closer to an edge than a twentieth of the picture.
      const move = (at, lo, hi) => +(Math.max(Math.min(0, n * .05 - lo), Math.min(Math.max(0, n * .95 - hi), (n / 2 - (at * .6 + (lo + hi) / 2 * .4)))) / n * 100).toFixed(2);
      const c = { x: move(sx / w, l, r), y: move(sy / w, t, b), bg: d[3] > 250 ? `rgb(${d[0]} ${d[1]} ${d[2]})` : '' };
      centred.set(src, c);
      for (const i of document.querySelectorAll('.av.si img')) if (i.getAttribute('src') === src) { i.style.cssText = place(c); i.parentNode.style.background = c.bg; }
    } catch { /* it stays as it was drawn */ }
  };
  im.src = src; return null;
}
const av = (p, z = 38) => { const src = p.photo ? `/v1/photos/${encodeURIComponent(p.photo)}` : p.pfp, c = p.si && src ? centre(src) : null, two = label(p).replace(/^(c|si):/, '').split(/\s+/).filter(Boolean).map((x) => [...x][0]).slice(0, 2).join('').toUpperCase(); return `<span class="av ${p.si ? 'si' : ''}" style="--z:${z}px${c?.bg ? `;background:${c.bg}` : ''}" data-two="${esc(two)}" aria-hidden="true">${src ? `<img src="${esc(src)}" alt="" style="${place(c)}">` : esc(two)}</span>`; };
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('.av')) { const a = e.target.closest('.av'); a.textContent = a.dataset.two; a.style.background = ''; } }, true);
// A group's picture is its people: up to four, circles and squares together.
const gav = (g, z = 38) => { const m = g.members.slice(0, 4).map(one); return `<span class="gav n${m.length} ${z < 32 ? 'tiny' : ''}" style="--z:${z}px" aria-hidden="true">${m.length ? m.map((p) => av(p, Math.round(z * (m.length === 1 ? .62 : .4)))).join('') : ic('users', Math.round(z * .46))}</span>`; };
const pic = (k, z) => (isGroup(k) ? gav(Mine.group(k) || { members: [] }, z) : S.people[k] ? av(one(k), z) : `<span class="disc" style="width:${z}px;height:${z}px">${ic('alarm', Math.round(z * .5))}</span>`);
const nameOf = (k) => (isGroup(k) ? S.mine[k]?.name || 'Group' : S.people[k] ? label(S.people[k]) : '');
const names = (l, most = 3) => (l.length > most ? `${l.slice(0, most - 1).join(', ')} and ${l.length - most + 1} others` : l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '');
const sizes = (g) => { const si = g.members.filter((k) => S.people[k].si).length, c = g.members.length - si; return [c && plural(c, '1 Carbon', '# Carbons'), si && plural(si, '1 Silicon', '# Silicons')].filter(Boolean).join(', ') || 'Empty'; };
const faces = (ks, z = 30, most = 6) => `<span class="stack">${ks.slice(0, most).map((k) => pic(k, z)).join('')}${ks.length > most ? `<span class="av" style="--z:${z}px">+${ks.length - most}</span>` : ''}</span>`;
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const mid = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const back = (t) => Math.round((mid(new Date()) - mid(new Date(t))) / 864e5);
const dayName = (t) => { const n = back(t); return n < 1 ? 'Today' : n < 2 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }); };
const short = (t) => (back(t) < 1 ? clock(t) : back(t) < 2 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', back(t) < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }));
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i).toLocaleDateString('en-GB', { month: 'long' }));
// When something will happen, the way you would say it.
const soon = (t) => { const n = -back(t), d = new Date(t); return `${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 && n < 7 ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : n < 0 ? dayName(t) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(Math.abs(n) > 180 ? { year: 'numeric' } : {}) })}, ${clock(t)}`; };
function bday([m, d, y]) {
  const now = mid(new Date()); let next = new Date(now.getFullYear(), m - 1, d); if (next < now) next = new Date(now.getFullYear() + 1, m - 1, d);
  const days = Math.round((next - now) / 864e5), turns = y ? next.getFullYear() - y : 0;
  return { text: `${d} ${MONTHS[m - 1]}${y ? ` ${y} (${days ? turns - 1 : turns})` : ''}`, days, turns, next };
}
const REACH = { notify: ['Notify', 'bell'], quiet: ['Mute', 'quiet'], block: ['Block', 'ban'] };

/* ---------- Sidebar ---------- */
const at = (p, tab) => `#p-${p.k}${tab ? '-messages' : ''}`;
const cur = (p) => (view.page === 'person' && view.k === p.k ? 'aria-current="page"' : '');
const marks = (p) => (p.reach === 'notify' ? '' : `<span role="img" aria-label="${p.reach === 'quiet' ? 'Muted' : 'Blocked'}" title="${p.reach === 'quiet' ? 'Muted' : 'Blocked'}">${ic(REACH[p.reach][1], 16)}</span>`);
const count = (n) => (n ? `<span class="n" aria-label="${n} unread">${n}</span>` : '');
const cake = (p) => { const n = saved(p) && p.bday ? bday(p.bday).days : 99, t = n ? n === 1 ? 'Birthday tomorrow' : `Birthday in ${n} days` : 'Birthday today'; return n < 8 ? `<span role="img" aria-label="${t}" title="${t}">${ic('cake', 16)}</span>` : ''; };
const personRow = (p) => `<a class="row ${unread(p) ? 'un' : ''} ${p.reach === 'block' ? 'off' : ''}" href="${at(p, unread(p))}" data-f="r-${p.k}" ${cur(p)}>${av(p)}<span class="w"><span class="t">${esc(label(p))}</span><span class="s">${esc(saved(p) && p.note ? p.note : p.id)}</span></span><span class="e">${cake(p)}${marks(p)}${count(unread(p))}</span></a>`;
const msgRow = (p, m = last(p)) => { return `<a class="row msg ${unread(p) ? 'un' : ''} ${p.reach === 'block' ? 'off' : ''}" href="${at(p, 1)}" data-f="r-${p.k}" ${cur(p)}>${av(p)}<span class="w"><span class="t">${esc(label(p))}</span><span class="s">${m.me ? 'You: ' : ''}${esc(m.body)}</span></span><span class="e"><time>${short(m.t)}</time><span style="display:flex;gap:6px;align-items:center">${marks(p)}${count(unread(p))}</span></span></a>`; };
const group = (title, items, row) => (items.length ? `<section><h2>${title}</h2>${items.map((p) => row(p)).join('')}</section>` : '');

const mine = () => ({ name: S.me.display_name, real: S.me.id, pfp: /^https:/.test(S.me.pfp_url || '') ? S.me.pfp_url : '', si: S.me.kind === 'silicon' });
let said = [], seek = { id: '', state: '' }, seekTimer;
// Looks up a full ID, and through your messages, a moment after you stop typing.
function search() {
  clearTimeout(seekTimer); const q = S.q.trim().toLowerCase(), id = /^(c|si):.{2,}/.test(q); said = []; seek = { id: q, state: id ? 'looking' : '' }; side();
  if (q.length < 3) return;
  seekTimer = setTimeout(async () => {
    try { if (id) { const r = await Data.find(q); if (seek.id === q) seek.state = r.me ? 'me' : r.k ? 'found' : 'none'; } else { const all = await Data.said(); if (seek.id === q) said = all.filter((m) => m.body.toLowerCase().includes(q)); } }
    catch (e) { if (seek.id === q) seek.state = 'failed'; }
    if (seek.id === q) side();
  }, 350);
}
const groupRow = (g) => `<a class="row" href="#${g.k}" data-f="r-${g.k}" ${view.page === 'group' && view.k === g.k ? 'aria-current="page"' : ''}>${gav(g)}<span class="w"><span class="t">${esc(g.name)}</span><span class="s">${esc(g.note || sizes(g))}</span></span></a>`;
const TABS = { people: '#home', groups: '#groups', messages: '#inbox' };
const list0 = (all) => all.some((p) => (S.kind === 'si') === p.si && (saved(p) || p.reach === 'block' || waiting().some((x) => x.k === p.k)));
function side() {
  const all = P(), n = all.reduce((s, p) => s + (p.reach === 'block' ? 0 : unread(p)), 0), q = S.q.trim().toLowerCase();
  $('#pills').innerHTML = [['people', 'People', 0], ['groups', 'Groups', 0], ['messages', 'Inbox', n]].map(([k, t, c]) => `<button type="button" role="tab" aria-selected="${S.list === k}" data-do="list" data-v="${k}" data-f="l-${k}">${t}${count(c)}</button>`).join('');
  const page = (h, icon, t, c = '') => `<a class="fr" href="#${h}" data-f="n-${h}" ${view.page === h ? 'aria-current="page"' : ''}><i>${ic(icon)}</i><span>${t}</span>${c}</a>`, due = Mine.due().length;
  $('#foot').innerHTML = `${page('reminders', 'alarm', 'Reminders', due ? `<span class="n" aria-label="${due} due">${due}</span>` : '')}${page('preferences', 'gear', 'Settings')}
    <div class="you"><a class="fr" href="#me" data-f="n-me" ${view.page === 'me' ? 'aria-current="page"' : ''}>${av(mine(), 30)}<span><b>${esc(S.me.display_name || S.me.id)}</b><small>Profile</small></span></a><button type="button" class="icb" data-do="menu" data-menu="me" data-f="m-me" aria-label="Account" aria-haspopup="menu" aria-expanded="${menuFor === 'me'}">${ic('more')}</button></div>`;
  const by = (a, b) => label(a).localeCompare(label(b)), list = $('#list'), y = list.scrollTop;
  let html = '';
  if (q) {
    const hit = all.filter((p) => (saved(p) || p.last || p.reach !== 'notify') && `${p.name || ''} ${p.real} ${p.id} ${p.note || ''} ${p.email || ''} ${p.phone || ''}`.toLowerCase().includes(q)).sort((a, b) => b.trust - a.trust || by(a, b));
    const spoke = all.map((p) => [p, said.find((m) => m.k === p.k)]).filter(([, m]) => m);
    const exact = /^(c|si):./.test(q) && !hit.some((p) => p.id === q), found = exact && all.find((p) => p.id === q);
    html = group('Groups', Mine.groups().filter((g) => `${g.name} ${g.note}`.toLowerCase().includes(q)), groupRow) + group('People', hit, personRow) + (spoke.length ? `<section><h2>In messages</h2>${spoke.map(([p, m]) => msgRow({ ...p, un: 0 }, m)).join('')}</section>` : '') + (found ? group('Not in contacts', [found], personRow) : '');
    if (!html) html = exact && seek.state !== 'none' ? `<div class="none" role="status">${{ me: 'This is your own ID.', failed: 'Search failed. Check the connection, then try again.' }[seek.state] || `Searching for ${esc(q)}…`}</div>` : `<div class="none" role="status"><b>${exact ? `No one has the ID ${esc(q)}` : `No results for “${esc(S.q.trim())}”`}</b>${exact ? 'IDs start with c: for a Carbon, si: for a Silicon.' : 'A full ID, like c:maya or si:relay, finds anyone on Team of Silicons.'}</div>`;
  } else if (S.list === 'messages') {
    const box = all.filter((p) => p.last).sort((a, b) => last(b).t - last(a).t);
    html = !box.length ? `<div class="none"><span class="disc">${ic('mail', 20)}</span><b>No messages yet</b>Sent and received messages appear here.<button type="button" class="btn" data-do="write">New message</button></div>` : group('New people', box.filter((p) => !saved(p) && p.reach === 'notify'), msgRow) + group(n ? `Conversations <button type="button" class="link" data-do="allread" style="font-size:13px;padding:0">Mark all read</button>` : 'Conversations', box.filter((p) => saved(p) || p.reach !== 'notify'), msgRow);
  } else if (S.list === 'groups') {
    const all = Mine.groups();
    html = all.length ? group(plural(all.length, '1 group', '# groups'), all, groupRow) : `<div class="none"><span class="disc">${ic('users', 20)}</span><b>No groups yet</b>A group gets messages, reminders and profile details in one go.<button type="button" class="btn" data-do="newgroup">New group</button></div>`;
  } else {
    const k = (p) => S.kind === 'all' || (S.kind === 'si') === p.si, mine = all.filter((p) => saved(p) && k(p));
    html = `<div class="kinds" role="group" aria-label="Kind">${[['all', 'All'], ['c', 'Carbons'], ['si', 'Silicons']].map(([v, t]) => `<button type="button" data-do="kind" data-v="${v}" data-f="k-${v}" aria-pressed="${S.kind === v}">${t}</button>`).join('')}</div>`
      + group('New people', waiting().filter(k), personRow) + group('Your Silicons', mine.filter((p) => ours(p) && p.reach !== 'block').sort((a, b) => b.trust - a.trust || by(a, b)), personRow)
      + group('Trusted', mine.filter((p) => !ours(p) && p.trust > 1 && p.reach !== 'block').sort((a, b) => b.trust - a.trust || by(a, b)), personRow)
      + group('Contacts', mine.filter((p) => !ours(p) && p.trust === 1 && p.reach !== 'block').sort(by), personRow) + group('Blocked', all.filter((p) => k(p) && p.reach === 'block').sort(by), personRow);
  }
  if (S.list === 'people' && !q && S.kind !== 'all' && !list0(all)) html += `<div class="none"><i class="av ${S.kind === 'si' ? 'si' : ''}" style="--z:40px"></i><b>No ${S.kind === 'si' ? 'Silicons' : 'Carbons'} yet</b>${S.kind === 'si' ? 'Add one by ID, like si:relay.' : 'Add one by ID, like c:maya.'}</div>`;
  if (S.list === 'people' && !q && S.kind === 'all' && empty()) html += '<div class="none start"><b>No contacts yet</b>Anyone can be added by ID.<button type="button" class="btn" data-do="add">Add contact</button></div>';
  list.innerHTML = html; list.scrollTop = y;
  document.title = `${n ? `(${n}) ` : ''}${view.page === 'person' && S.people[view.k] ? label(S.people[view.k]) : view.page === 'group' ? S.mine[view.k]?.name || 'Group' : { preferences: 'Settings', reminders: 'Reminders', me: 'Profile', inbox: 'Inbox', write: 'New message', groups: 'Groups' }[view.page] || 'Contacts'}`;
}

/* ---------- Pages ---------- */
const seg = (name, act, now, opts) => `<div class="seg" role="radiogroup" aria-label="${name}">${opts.map(([v, t, i]) => `<button type="button" role="radio" data-do="${act}" data-v="${v}" data-f="${act}-${v}" aria-checked="${now === v}" tabindex="${now === v || (!opts.some((o) => o[0] === now) && v === opts[0][0]) ? 0 : -1}">${i ? ic(i, 17) : ''}${t}</button>`).join('')}</div>`;
const backBtn = '<button type="button" class="icb back" data-do="home" aria-label="Back to the list">' + ic('back', 22) + '</button>';

// One line of a list: what it is, then what it says. Lists on a contact, a group and a profile all use it.
const line = (name, body, end = '') => `<div class="ln"><dt>${name}</dt><dd>${body}</dd>${end}</div>`;
const setting = (name, says, control, more = '') => `<div class="set"><div class="what"><b>${name}</b><small>${says}</small></div><div class="ctl">${control}</div>${more}</div>`;
const act = (icon, text, attrs, main) => { const tag = /href=/.test(attrs) ? 'a' : 'button'; return `<${tag} ${tag === 'a' ? '' : 'type="button"'} class="act ${main ? 'main' : ''}" ${attrs}>${ic(icon, 18)}<span>${text}</span></${tag}>`; };
const moreBtn = (id) => act('more', 'More', `data-do="${id}" data-menu="${id}" data-f="${id}" aria-label="More" aria-haspopup="menu" aria-expanded="${menuFor === id}"`);
const OUT = 'target="_blank" rel="noopener"';
const NOTE = (p) => (p.si ? 'What this Silicon does, when to ask' : 'How you met, what to remember');

function person(p) {
  const nm = esc(label(p)), s = saved(p), first = esc(!p.si && (!s || p.name === p.real) ? label(p).split(' ')[0] : label(p)), { tab } = view;
  const says = (k) => (k === 'bday' ? bday(p.bday).text : p[k]), F = [['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['bday', 'Birthday']], have = F.filter(([k]) => p[k] || edit === k), gone = F.filter((x) => !have.includes(x));
  const field = ([k, t, type]) => (edit === k ? line(t, k === 'bday' ? birthday(p) : `<input class="in" id="ed" data-k="${k}" type="${type}" aria-label="${t}" value="${esc(p[k])}">`)
    : line(t, `<button type="button" class="v" data-do="edit" data-v="${k}" data-f="e-${k}" aria-label="Edit ${t.toLowerCase()}, ${esc(says(k))}">${esc(says(k))}</button>`, k === 'bday' ? '' : `<button type="button" class="icb" data-do="copy" data-v="${esc(p[k])}" aria-label="Copy ${t.toLowerCase()}" title="Copy">${ic('copy', 16)}</button>`));
  const add = gone.length ? line(have.length ? 'Add' : 'Details', `<div class="chips">${gone.map(([k, t]) => `<button type="button" class="chip add" data-do="edit" data-v="${k}" data-f="e-${k}" aria-label="Add ${t.toLowerCase()}">${ic('plus', 15)}${t}</button>`).join('')}${p.si || p.reach === 'block' ? '' : `<button type="button" class="chip ask" data-do="askfor" data-f="askfor">${ic('chat', 14)}Ask ${first}</button>`}</div>`) : '';
  const lvl = p.trust > 2 ? 'own' : String(p.trust);
  const trust = { 1: 'Sees profile details set to Contacts', 2: 'Sees details set to Trusted, and comes first in lists', own: 'Ranks above Trusted, sees the same details' }[lvl];
  const why = { notify: 'A Ting for every message in this inbox', quiet: 'Messages wait in the inbox, no Ting', block: `Messages are refused, and ${first} is told` }[p.reach];
  const about = s ? `${theirPage(p, first)}
    <section class="sec"><dl class="lines">${have.map(field).join('')}${add}${groupsLine(p)}${remindersLine(p.k)}</dl></section>
    <section class="sec"><h2>Access</h2><div class="sets">
      ${setting('Trust', trust, seg('Trust', 'trust', lvl, [['1', 'Contact'], ['2', 'Trusted'], ['own', 'Custom']]), lvl === 'own' ? `<label class="lvl">Level<input class="in" id="lvl" type="number" min="3" max="255" value="${p.trust}" inputmode="numeric"><span>3 to 255</span></label>` : '')}
      ${setting('Notifications', why, seg('Notifications', 'reach', p.reach, Object.entries(REACH).map(([v, [t]]) => [v, t])))}
      ${sharing(p.k, first)}</div></section>
    <p class="fine">Private to you and the apps connected to Contacts.</p>`
    : `${theirPage(p, first)}<section class="sec"><dl class="lines">${p.last && !p.last.me ? line('Wrote', `<a class="wrote" href="${at(p, 1)}">${esc(p.last.body)}</a>`, `<time class="at">${short(p.last.t)}</time>`) : ''}${line('Kind', p.si ? 'Silicon' : 'Carbon')}${p.si && p.by ? line('Custodian', ours(p) ? 'You' : esc(custodian(p) === p.by.id ? p.by.id : `${custodian(p)}, ${p.by.id}`)) : ''}</dl></section>`;
  const note = !s ? '' : edit === 'note' ? `<textarea class="in" id="ed" data-k="note" aria-label="Note" maxlength="10000" placeholder="${NOTE(p)}">${esc(p.note)}</textarea>` : `<button type="button" class="note ${p.note ? '' : 'blank'}" data-do="edit" data-v="note" data-f="e-note" ${p.note ? `aria-label="Edit note: ${esc(p.note)}"` : ''}><span>${esc(p.note) || 'Add a note'}</span>${ic('pencil', 15)}</button>`;
  const banner = s ? '' : `<div class="new"><p><b>${p.reach === 'block' ? 'Blocked' : 'Not in contacts'}</b>${p.reach === 'block' ? 'Messages here are refused.' : p.reach === 'quiet' ? 'Muted. Messages arrive without a Ting.' : p.last ? { notify: 'Messages arrive with a Ting.', quiet: 'New people are muted in Settings.', refuse: 'New messages are refused until this contact is saved.' }[S.unknown] : 'Saving adds a note, details and reminders.'}</p><div class="acts">${p.reach === 'block' ? '<button type="button" class="btn" data-do="reach" data-v="notify">Unblock</button>' : `<button type="button" class="btn main" data-do="save" data-f="save">Save contact</button>${p.reach === 'quiet' ? '<button type="button" class="btn" data-do="reach" data-v="notify">Unmute</button>' : '<button type="button" class="btn" data-do="reach" data-v="quiet">Mute</button>'}<button type="button" class="btn" data-do="reach" data-v="block">Block</button>`}</div></div>`;
  return `<article class="person" data-tab="${tab}">
    <header class="ph">${backBtn}${s ? `<button type="button" class="pic" data-do="photo" aria-label="Change photo" title="Change photo">${av(p, 84)}<i>${ic('camera', 14)}</i></button>` : av(p, 84)}
      <div class="who">${edit === 'name' ? `<input class="in h" id="ed" data-k="name" aria-label="Name" maxlength="200" value="${nm}">` : s ? `<button type="button" class="nm" data-do="edit" data-v="name" data-f="e-name" title="Rename"><h1>${nm}</h1>${ic('pencil', 16)}</button>` : `<h1 tabindex="-1">${nm}</h1>`}${S.pages[p.k]?.headline ? `<p class="hl">${esc(S.pages[p.k].headline)}</p>` : ''}
      <div class="sub">${s && p.name !== p.real ? `<span>${esc(p.real)}</span>` : ''}<button type="button" data-do="copy" data-v="${esc(p.id)}" aria-label="Copy ID ${esc(p.id)}">${esc(p.id)}${ic('copy', 14)}</button>${p.si && p.by ? `<span title="Custodian: ${ours(p) ? 'you' : esc(p.by.id)}">${esc(kind(p))}</span>` : ''}${p.trust > 1 ? `<span class="tag">${ic('shield', 15)}Trusted</span>` : ''}${p.reach === 'notify' || !s ? '' : `<span class="tag" ${p.reach === 'block' ? 'style="color:var(--bad)"' : ''}>${ic(REACH[p.reach][1], 15)}${p.reach === 'quiet' ? 'Muted' : 'Blocked'}</span>`}</div>${note}</div>
    </header>
    <nav class="strip" aria-label="With ${nm}">${act('mail', 'Message', `href="${at(p, 1)}" data-do="message" data-f="a-msg"`, s)}${act('chat', 'DM', `href="${esc(inDM(p))}" ${OUT} data-f="dm" title="Open the chat in Silicon DM"`)}${act('phone', 'Ring', `data-do="ring" data-v="${esc(p.id)}" data-f="a-ring" title="Copy the ID and open Silicon Ring"`)}${act('meet', 'Introduce', `data-do="intro" data-f="a-intro" ${p.reach === 'block' ? 'disabled' : ''}`)}${act('alarm', 'Reminder', `data-do="remind" data-v="${p.k}" data-f="a-rem"`)}${moreBtn('with')}</nav>${banner}
    <nav class="tabs" aria-label="${nm}"><a href="${at(p)}" data-f="t-a" ${tab === 'about' ? 'aria-current="page"' : ''}>About</a><a href="${at(p, 1)}" data-f="t-m" ${tab === 'messages' ? 'aria-current="page"' : ''}>Messages${tab === 'messages' ? '' : count(unread(p))}</a></nav>
    <div class="about">${about}</div>
    ${tab === 'messages' ? `<section class="msgs" aria-label="Messages with ${nm}">${thread(p)}</section>` : ''}</article>`;
}
function log(p) {
  const nm = esc(label(p)); let day = '';
  const lines = p.msgs.map((m, i) => {
    const d = dayName(m.t), head = d !== day ? `<p class="day">${d}</p>` : '', next = p.msgs[i + 1]; day = d;
    const end = !next || !!next.me !== !!m.me || next.t - m.t > 6e5 || dayName(next.t) !== d;
    return `${head}<div class="m ${m.me ? 'me' : ''}"><p>${esc(m.body)}</p><button type="button" class="icb" data-do="delmsg" data-v="${m.id}" aria-label="Delete message: ${esc(m.body.slice(0, 30))}">${ic('trash', 15)}</button></div>${end ? `<span class="when ${m.me ? 'me' : ''}">${clock(m.t)}${m.me && !next ? (m.read ? ' · Read' : ' · Sent') : ''}</span>` : ''}`;
  }).join('');
  const out = p.out.map((o) => `<div class="m me"><p style="opacity:.6">${esc(o.body)}</p></div><span class="when me" ${o.state === 'failed' ? 'role="alert" style="color:var(--bad);text-align:right"' : ''}>${o.state === 'failed' ? `${esc(o.why)} <button type="button" class="link" data-do="resend" data-v="${o.key}">Try again</button> <button type="button" class="link" data-do="drop" data-v="${o.key}">Discard</button>` : 'Sending'}</span>`).join('');
  if (p.why && !lines) return `<p class="quiet">Messages didn’t load. ${esc(p.why)}<br><button type="button" class="btn" style="margin-top:12px" data-do="reload">Try again</button></p>`;
  if (!p.loaded) return '<p class="quiet" role="status">Loading messages…</p>' + out;
  if (!lines && !out) return `<div class="hush">${av(p, 64)}<b>No messages yet</b><span>A first message reaches ${esc(label(p))} with a Ting.</span><div class="acts"><button type="button" class="btn" data-do="draft" data-v="hello">Say hello</button>${Mine.filled().length ? '<button type="button" class="btn" data-do="draft" data-v="mine">Send profile</button>' : ''}${p.si ? '' : '<button type="button" class="btn" data-do="askfor">Ask for details</button>'}</div></div>`;
  return (p.more ? '<button type="button" class="btn older" data-do="older">Earlier messages</button>' : '') + lines + out;
}
function thread(p) {
  const nm = esc(label(p));
  return `<div class="log" role="log">${log(p)}</div>
    ${p.reach === 'block' ? `<div class="say2">${nm} is blocked and can’t reply.<button type="button" class="btn" data-do="reach" data-v="notify">Unblock</button></div>` : ''}
    <form class="write" id="write"><div class="cw"><textarea id="body" rows="1" maxlength="10000" placeholder="Message ${nm}" aria-label="Message ${nm}">${esc(S.drafts[p.k])}</textarea><button class="btn main" aria-label="Send" ${(S.drafts[p.k] || '').trim() ? '' : 'disabled'}>${ic('up')}</button></div><small>Goes to ${nm}’s Contacts inbox. Longer chats belong in <a href="${esc(inDM(p))}" target="_blank" rel="noopener">DM</a>.</small></form>`;
}
function birthday(p) {
  const [m, d, y] = p.bday || [];
  return `<form class="bd" id="bd"><select class="in" id="bm" aria-label="Month"><option value="">Month</option>${MONTHS.map((t, i) => `<option value="${i + 1}" ${m === i + 1 ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="in" id="bdd" type="number" min="1" max="31" placeholder="Day" aria-label="Day" value="${d || ''}"><input class="in" id="by" type="number" min="1900" max="${NOW.getFullYear()}" placeholder="Year (optional)" aria-label="Year, optional" value="${y || ''}"><p class="err" id="be" role="alert" hidden></p><div class="btns">${p.bday ? '<button type="button" class="btn plain bad" data-do="nobday">Remove</button>' : ''}<button type="button" class="btn plain" data-do="stop">Cancel</button><button class="btn main">Save</button></div></form>`;
}
const empty = () => !P().some((p) => saved(p) || p.last);
// The mark, large: a square for Silicons, a circle for Carbons.
const shapes = '<svg class="shapes" viewBox="0 0 24 11" fill="currentColor" aria-hidden="true"><rect width="11" height="11" rx="2"/><circle cx="18.5" cy="5.5" r="5.5"/></svg>';
const KINDS = `<div class="kindsof"><div><i class="av si" style="--z:44px"></i><b>Silicon</b><span>An agent, with an ID like si:relay.</span></div><div><i class="av" style="--z:44px"></i><b>Carbon</b><span>A person, with an ID like c:maya.</span></div></div>`;
// The one person home asks you about, what you've typed so far, and who you said to skip.
const hint = { k: '', v: '', skip: new Set() };
const closest = (a, b) => ours(b) - ours(a) || b.trust - a.trust || (last(b)?.t || 0) - (last(a)?.t || 0) || label(a).localeCompare(label(b));
const plural = (n, one, many) => (n === 1 ? one : many.replace('#', n));
function tile(p) {
  const src = p.photo ? `/v1/photos/${encodeURIComponent(p.photo)}` : p.pfp;
  return `<a class="tile" href="${at(p)}" data-f="h-${p.k}">${src ? `<img class="glow" src="${esc(src)}" alt="">` : ''}${av(p, 76)}<span class="t">${esc(label(p))}</span><span class="s">${esc(p.note || (ours(p) ? 'Your Silicon' : p.id))}</span></a>`;
}
function askNote(people) {
  const open = people.filter((p) => !p.note && !hint.skip.has(p.k)), p = open.find((x) => x.k === hint.k) || open[0];
  if (!p) return '';
  if (p.k !== hint.k) { hint.k = p.k; hint.v = ''; }
  const nm = esc(label(p));
  return `<section class="panel"><header>${av(p, 40)}<div><h2>Add a note about ${nm}</h2><p>Shown under the name, only to you.</p></div></header>
    <form id="hint"><input class="in" id="hn" maxlength="10000" autocomplete="off" aria-label="Note about ${nm}" placeholder="${p.si ? 'Reviews layouts before they ship' : 'Met at the spring workshop'}" value="${esc(hint.v)}"><div class="btns">${open.length > 1 ? '<button type="button" class="btn plain" data-do="skip" data-f="skip">Skip</button>' : ''}<button class="btn main" ${hint.v.trim() ? '' : 'disabled'}>Save note</button></div></form></section>`;
}
// What's next: reminders and birthdays together, and a way to add either.
function comingUp(people) {
  const cakes = people.filter((p) => p.bday).map((p) => ({ p, b: bday(p.bday) })).filter((x) => x.b.days < 60).map(({ p, b }) => ({ t: b.next.getTime(), html: cakeRow(p, b) }));
  const all = [...cakes, ...Mine.coming().map((r) => ({ t: r.next, html: remRow(r) }))].sort((a, b) => a.t - b.t).slice(0, 4), none = people.filter((p) => !p.bday && !p.si).slice(0, 5);
  const ask = none.length ? `<div class="faces">${none.map((p) => `<button type="button" data-do="addbday" data-k="${p.k}" data-f="a-${p.k}" aria-label="Add ${esc(label(p))}’s birthday" title="${esc(label(p))}">${av(p, 36)}</button>`).join('')}</div>` : '';
  return `<section class="panel"><header><div><h2>Coming up</h2>${all.length ? '' : '<p>Nothing scheduled.</p>'}</div><button type="button" class="btn" data-do="remind" data-f="h-remind">${ic('plus', 15)}Reminder</button></header>${all.length ? `<div class="rows">${all.map((x) => x.html).join('')}</div>` : ''}${ask && all.length < 3 ? `<div class="addto"><span>Add a birthday</span>${ask}</div>` : ''}</section>`;
}
const cakeRow = (p, b) => `<a class="row" href="${at(p)}" data-f="b-${p.k}">${av(p, 40)}<span class="w"><span class="t">${esc(label(p))}’s birthday</span><span class="s">${b.next.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${b.turns ? `, turns ${b.turns}` : ''}</span></span><span class="e">${b.days ? (b.days === 1 ? 'Tomorrow' : `In ${b.days} days`) : 'Today'}</span></a>`;
const remWho = (r) => [r.who && nameOf(r.who), r.repeat !== 'none' && Mine.REPEATS[r.repeat].toLowerCase().replace('every weekday', 'weekdays')].filter(Boolean).join(', ') || 'Personal';
const remRow = (r) => `<button type="button" class="row rem" data-do="editrem" data-v="${r.k}" data-f="${r.k}">${pic(r.who, 40)}<span class="w"><span class="t">${esc(r.text)}</span><span class="s">${esc(remWho(r))}</span></span><span class="e">${soon(r.next)}</span></button>`;
// One that has rung stays until you say it's done.
function dueCard(r) {
  const s = r.sent && r.sent.when === r.due ? r.sent : null, who = esc(nameOf(r.who)), many = isGroup(r.who);
  const told = !r.them || !s ? '' : s.state === 'missed' ? `<p class="say warn">Not sent to ${who}: this computer was off. <button type="button" class="link" data-do="latesend" data-v="${r.k}">Send now</button></p>` : s.state === 'sending' ? `<p class="say">Sending to ${who}…</p>` : s.failed.length ? `<p class="say warn">${s.ok ? `Sent to ${s.ok}. ` : ''}Not sent to ${esc(names(s.failed.map((x) => nameOf(x.k) || 'a removed contact')))}. ${esc(s.failed[0].why)}</p>` : `<p class="say">${many ? `Sent to everyone in ${who}` : `Also sent to ${who}`}</p>`;
  return `<div class="card due"><div class="row">${pic(r.who, 40)}<span class="w"><span class="t">${esc(r.text)}</span><span class="s">${esc(remWho(r))}</span></span><span class="e">${soon(r.due)}</span></div>${told}<div class="acts"><button type="button" class="btn main" data-do="done" data-v="${r.k}" data-f="d-${r.k}">Done</button><button type="button" class="btn" data-do="later" data-v="${r.k}" data-n="hour">In an hour</button><button type="button" class="btn" data-do="later" data-v="${r.k}" data-n="day">Tomorrow</button>${r.who && !many && S.people[r.who] ? `<a class="btn plain" href="#p-${r.who}-messages">Message ${who}</a>` : ''}</div></div>`;
}
// People you haven't saved who wrote to you, each with what you can do about it.
const askCards = (w) => (w.length ? `<div class="need">${w.map((p) => `<div class="card"><a class="row" href="${at(p, 1)}">${av(p)}<span class="w"><span class="t">${esc(p.real)}</span><span class="s">${esc(p.id)} · ${esc(kind(p))}</span></span><span class="e">${short(last(p).t)}</span></a><blockquote>${esc(last(p).body)}</blockquote><div class="acts"><button type="button" class="btn main" data-do="save" data-k="${p.k}">Save contact</button><button type="button" class="btn" data-do="reach" data-v="quiet" data-k="${p.k}">Mute</button><button type="button" class="btn" data-do="reach" data-v="block" data-k="${p.k}">Block</button></div></div>`).join('')}</div>` : '');
const unreadFrom = () => P().filter((p) => saved(p) && p.reach !== 'block' && unread(p)).sort((a, b) => last(b).t - last(a).t);
function pagePanel() {
  if (Mine.filled().some((f) => f !== 'silicons')) return '';
  return `<section class="panel"><header>${av(mine(), 40)}<div><h2>Your profile</h2><p>Role, contact details, and who sees each one.</p></div></header><div class="btns"><a class="btn main" href="#me" data-f="h-me">Set up</a></div></section>`;
}
function home() {
  if (empty()) return `<div class="scroll"><div class="col first">${shapes}<h1 tabindex="-1">Add your first contact</h1><p>Every Carbon and Silicon has an ID. Save one with a name and a note, then message, remind and introduce from one place.</p><button type="button" class="btn main" data-do="add">Add contact</button>${KINDS}</div></div>`;
  const w = waiting(), un = unreadFrom(), due = Mine.due();
  const people = P().filter((p) => saved(p) && p.reach !== 'block').sort(closest), shown = people.slice(0, 8), more = people.length < 4 || people.length === 7, n = shown.length + more, cols = n === 6 ? 3 : n === 8 ? 4 : n;
  const total = un.reduce((n, p) => n + unread(p), 0), from = plural(un.length, label(un[0] || {}), '# people');
  const title = w.length ? (w.length < 3 ? `New message${w.length > 1 ? 's' : ''} from ${w.map(label).join(' and ')}` : `New messages from ${w.length} people`) : un.length ? plural(total, `New message from ${from}`, `# new messages from ${from}`) : due.length ? plural(due.length, '1 reminder due', '# reminders due') : 'All caught up';
  const under = w.length ? 'Not in contacts yet.' : un.length ? 'Unread in the inbox.' : due.length ? 'Kept here until marked done.' : 'No new messages or reminders.';
  const pair = askNote(people) + comingUp(people) + pagePanel();
  return `<div class="scroll"><div class="col home"><h1 tabindex="-1">${esc(title)}</h1>${under ? `<p class="lead">${under}</p>` : ''}
    ${askCards(w)}
    ${un.length ? `<section class="sec">${w.length ? '<h2>Unread</h2>' : ''}<div class="box">${un.map((p) => msgRow(p)).join('')}</div></section>` : ''}
    ${due.length ? `<section class="sec">${w.length || un.length ? '<h2>Due</h2>' : ''}<div class="need">${due.map(dueCard).join('')}</div></section>` : ''}
    ${people.length ? `<section class="sec"><h2>People</h2><div class="tiles" style="--n:${cols}">${shown.map(tile).join('')}${!more ? '' : `<button type="button" class="tile add" data-do="add" data-f="h-add"><span class="disc">${ic('plus', 22)}</span><span class="t">Add contact</span><span class="s">By ID</span></button>`}</div></section>` : ''}
    ${pair ? `<div class="pair">${pair}</div>` : ''}</div></div>`;
}

/* ---------- Inbox, and writing ---------- */
const head = (title, lead, action = '') => `<header class="hd">${backBtn}<div><h1 tabindex="-1">${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div>${action}</header>`;
const writeTo = (list) => `<div class="pals">${list.map((x) => `<button type="button" data-do="write" data-v="${x.k}" data-f="w-${x.k}">${pic(x.k, 56)}<span>${esc(nameOf(x.k))}</span></button>`).join('')}</div>`;
const dear = () => [...P().filter((p) => saved(p) && p.reach !== 'block').sort(closest).slice(0, 5), ...Mine.groups().filter((g) => g.members.length).slice(0, 3)];
function inbox() {
  const w = waiting(), un = unreadFrom(), total = un.reduce((n, p) => n + unread(p), 0), all = P().filter((p) => p.last && !(w.some((x) => x.k === p.k)) && !unread(p)).sort((a, b) => last(b).t - last(a).t).slice(0, 4), pals = dear();
  const fresh = total + w.reduce((n, p) => n + unread(p), 0), lead = fresh ? `${fresh} unread` : w.length ? plural(w.length, '1 new sender', '# new senders') : 'All read';
  return `<div class="scroll"><div class="col home">${head('Inbox', lead, '<button type="button" class="btn main" data-do="write" data-f="i-write">New message</button>')}
    ${askCards(w)}${un.length ? `<section class="sec"><h2>Unread</h2><div class="box">${un.map((p) => msgRow(p)).join('')}</div></section>` : ''}
    ${all.length ? `<section class="sec"><h2>Earlier</h2><div class="box">${all.map((p) => msgRow(p)).join('')}</div></section>` : ''}
    ${pals.length ? `<section class="sec"><h2>Quick message</h2>${writeTo(pals)}</section>` : ''}
    <p class="fine">Messages reach any ID with a Ting. Longer chats belong in DM.</p></div></div>`;
}
let mail = '';
const toAll = () => Mine.everyone(picks.to?.keys || []);
function mailState() {
  const n = toAll().length, keys = picks.to.keys, skipped = [...new Set(keys.flatMap((k) => (isGroup(k) ? Mine.members(k) : [])))].filter((k) => S.people[k].reach === 'block').length;
  return [n > 1 ? `${n} separate messages. Recipients don’t see each other.${skipped ? ' Blocked contacts are skipped.' : ''}` : n ? `Goes to ${esc(nameOf(toAll()[0]))}’s inbox with a Ting.` : keys.length ? 'This group has no one to message.' : 'Contacts, groups, or any ID like c:maya.', n > 1 ? `Send to ${n}` : 'Send', !n || !mail.trim()];
}
function writePage() {
  const [say, go, off] = mailState(), pals = picks.to.keys.length ? [] : dear();
  return `<div class="scroll"><div class="col home">${head('New message')}<form id="mail"><div class="to"><b>To</b>${picker('to')}</div>
    ${pals.length ? `<section class="sec">${writeTo(pals)}</section>` : ''}
    <textarea class="in" id="mb" maxlength="10000" aria-label="Message" placeholder="Message">${esc(mail)}</textarea><div class="mf"><p id="mi">${say}</p><button class="btn main" id="ms" ${off ? 'disabled' : ''}>${go}</button></div></form></div></div>`;
}
function mailNow() { if (view.page !== 'write') return; const [say, go, off] = mailState(); $('#mi').innerHTML = say; $('#ms').textContent = go; $('#ms').disabled = off; }
function compose(keys = [], body = '') { newPick('to', { keys, groups: true, ids: true, wait: true, hint: 'Name, group or ID', on: () => (view.page === 'write' ? draw() : 0) }); mail = body; opening = keys.length ? 'mb' : 'pin-to'; go('#write'); }
// Starts a message in someone's conversation. You read it over and send it yourself.
function draft(k, text) { const had = (S.drafts[k] || '').trim(); S.drafts[k] = had && had !== text ? `${had}\n\n${text}` : text; opening = 'body'; go(`#p-${k}-messages`); }

/* ---------- Groups ---------- */
const USES = [['mail', 'One message to all', 'Sent separately to each member.'], ['alarm', 'Shared reminders', 'Rings here and reaches every member.'], ['eye', 'Shared details', 'A phone number only family sees.']];
function starts() {
  const all = P().filter((p) => saved(p) && p.reach !== 'block'), has = (l) => l.length && !Mine.groups().some((g) => g.members.length === l.length && l.every((p) => g.members.includes(p.k)));
  return [['My Silicons', all.filter(ours)], ['Trusted', all.filter((p) => p.trust > 1)], ['Carbons', all.filter((p) => !p.si)], ['Silicons', all.filter((p) => p.si)]].filter(([, l], i, a) => has(l) && a.findIndex(([, m]) => m.length === l.length && m.every((p, j) => p.k === l[j]?.k)) === i).slice(0, 3);
}
function groupsPage() {
  const all = Mine.groups(), st = starts();
  return `<div class="scroll"><div class="col home">${head('Groups', 'Private to you. Members aren’t notified.', '<button type="button" class="btn main" data-do="newgroup" data-f="g-new">New group</button>')}
    ${all.length ? `<section class="sec"><div class="tiles" style="--n:${Math.min(4, Math.max(3, all.length))}">${all.map((g) => `<a class="tile" href="#${g.k}" data-f="h-${g.k}">${gav(g, 84)}<span class="t">${esc(g.name)}</span><span class="s">${esc(sizes(g))}</span></a>`).join('')}</div></section>` : ''}
    ${st.length ? `<section class="sec"><h2>Suggested</h2><div class="box">${st.map(([t, l], i) => `<div class="row flat">${gav({ members: l.map((p) => p.k) }, 40)}<span class="w"><span class="t">${t}</span><span class="s">${esc(names(l.map(label)))}</span></span><button type="button" class="btn" data-do="newgroup" data-v="${i}" data-f="st-${i}">Create</button></div>`).join('')}</div></section>` : ''}
    ${all.length > 2 ? '' : `<section class="sec"><h2>What groups do</h2><div class="uses">${USES.map(([i, t, d]) => `<div><span class="disc">${ic(i, 19)}</span><b>${t}</b><span>${d}</span></div>`).join('')}</div></section>`}</div></div>`;
}
function groupPage(g) {
  const nm = esc(g.name), n = g.members.length, people = g.members.map(one).sort((a, b) => label(a).localeCompare(label(b))), ok = people.filter((p) => p.reach !== 'block'), reach = ok.length && ok.every((p) => p.reach === ok[0].reach) ? ok[0].reach : '', q = ok.filter((p) => p.reach === 'quiet').length, off = n ? '' : 'disabled';
  return `<article class="person" data-tab="about"><header class="ph">${backBtn}${gav(g, 84)}<div class="who"><button type="button" class="nm" data-do="editgroup" data-f="e-group" title="Edit group"><h1>${nm}</h1>${ic('pencil', 16)}</button><div class="sub"><span>${esc(sizes(g))}</span></div>${g.note ? `<button type="button" class="note" data-do="editgroup" data-f="e-gnote" aria-label="Edit note: ${esc(g.note)}"><span>${esc(g.note)}</span>${ic('pencil', 15)}</button>` : ''}</div></header>
    <nav class="strip" aria-label="With ${nm}">${act('mail', 'Message all', `data-do="write" data-v="${g.k}" data-f="a-msg" ${off}`, 1)}${act('meet', 'Introduce', `data-do="intro" data-f="a-intro" ${off}`)}${act('alarm', 'Reminder', `data-do="remind" data-v="${g.k}" data-f="a-rem"`)}${act('plus', 'Add people', 'data-do="editgroup" data-v="add" data-f="a-add"')}${moreBtn('withall')}</nav>
    <div class="about"><section class="sec"><h2>${plural(n, '1 member', '# members')}</h2>${n ? `<div class="rows">${people.map((p) => `<div class="row">${av(p, 40)}<a class="w" href="${at(p)}"><span class="t">${esc(label(p))}</span><span class="s">${esc(p.note || p.id)}</span></a>${marks(p)}<button type="button" class="icb" data-do="outof" data-v="${p.k}" aria-label="Remove ${esc(label(p))} from the group" title="Remove from the group">${ic('x', 16)}</button></div>`).join('')}</div>` : '<p class="say">Messages, reminders and access apply to every member.</p>'}</section>
    <section class="sec"><dl class="lines">${remindersLine(g.k)}</dl></section>
    ${n ? `<section class="sec"><h2>Access</h2><div class="sets">${ok.length ? setting('Notifications', reach === 'notify' ? 'A Ting for every message' : reach === 'quiet' ? 'Messages wait in the inbox, no Ting' : `${q} muted, ${ok.length - q} on`, seg('Notifications', 'greach', reach, [['notify', REACH.notify[0]], ['quiet', REACH.quiet[0]]])) : ''}${sharing(g.k, nm)}</div></section>` : ''}
    <p class="fine">Private to you. Members don’t see this group.</p></div></article>`;
}

/* ---------- Lines on a contact and a group ---------- */
const sw = (on, act, v, k, name) => `<button type="button" class="sw" role="switch" aria-checked="${on}" data-do="${act}" data-v="${v}" data-k="${k}" data-f="${act}-${v}" aria-label="${name}"><i></i></button>`;
const fieldName = (x) => Mine.FIELDS.find((f) => f[0] === x)[1];
// What they see of your profile: how much in one line, each detail when opened.
let sharingOf = '';
function sharing(k, first) {
  const all = Mine.filled(), many = isGroup(k), size = many ? Mine.members(k).length : 1, seen = all.filter((f) => Mine.seen(Mine.item(f), k) === size).length, open = sharingOf === k, T = 'Your profile';
  if (!many && S.people[k].reach === 'block') return setting(T, 'Hidden while blocked', '');
  if (!all.length) return setting(T, 'Only name, picture and ID are visible', '<a class="btn" href="#me" data-f="to-me">Set up</a>');
  const rows = () => `<div class="sees">${all.map((f) => { const n = Mine.seen(Mine.item(f), k); return `<div><span><b>${fieldName(f)}</b><small>${many && n && n < size ? `Visible to ${n} of ${size}` : esc(f === 'silicons' ? names(Mine.silicons().map(nameOf)) : Mine.words(f, Mine.item(f).v))}</small></span>${sw(n === size, 'see', f, k, `Show ${first} ${fieldName(f).toLowerCase()}`)}</div>`; }).join('')}${many ? '' : `<div class="foots"><span>${S.example ? '' : 'Profiles aren’t online yet. Send a copy instead.'}</span><button type="button" class="btn" data-do="as" data-v="${k}" data-f="as">Preview</button>${Object.keys(Mine.for(k)).length ? `<button type="button" class="btn" data-do="draft" data-v="mine" data-f="send-me">Send</button>` : ''}</div>`}</div>`;
  return setting(T, seen ? `${seen} of ${plural(all.length, '1 detail', '# details')} visible${many ? ' to all' : ''}` : 'Only name, picture and ID are visible', `<button type="button" class="btn" data-do="sharing" data-f="sharing" aria-expanded="${open}">${open ? 'Done' : 'Change'}</button>`, open ? rows() : '');
}
function groupsLine(p) {
  const mine = Mine.groupsOf(p.k);
  return line('Groups', `<div class="chips">${mine.map((g) => `<a class="chip" href="#${g.k}">${gav(g, 24)}<span>${esc(g.name)}</span></a>`).join('')}<button type="button" class="chip add" data-do="ingroups" data-menu="ingroups" data-f="ingroups" aria-haspopup="menu" aria-expanded="${menuFor === 'ingroups'}">${ic(mine.length ? 'pencil' : 'plus', mine.length ? 13 : 15)}${mine.length ? 'Edit' : 'Add to group'}</button></div>`);
}
function remindersLine(k) {
  const all = Mine.about(k).filter((r) => r.due || r.next < Infinity);
  return line('Reminders', `${all.map((r) => `<button type="button" class="rl" data-do="editrem" data-v="${r.k}" data-f="${r.k}"><span>${esc(r.text)}</span><small>${r.due ? '<b class="now">Due now</b>' : soon(r.next)}${r.repeat === 'none' ? '' : ` · ${Mine.REPEATS[r.repeat]}`}</small></button>`).join('')}<div class="chips">${all.length ? '' : '<button type="button" class="chip" data-do="touch" data-v="2weeks">Catch up every 2 weeks</button><button type="button" class="chip" data-do="touch" data-v="month">Monthly</button>'}<button type="button" class="chip add" data-do="remind" data-v="${k}" data-f="p-rem">${ic('plus', 15)}${all.length ? 'Reminder' : 'Other'}</button></div>`);
}

/* ---------- Reminders ---------- */
function remindersPage() {
  const due = Mine.due(), all = Mine.coming(), week = Date.now() + 7 * 864e5, people = P().filter((p) => saved(p) && p.reach !== 'block'), cakes = people.filter((p) => p.bday).map((p) => ({ p, b: bday(p.bday) })).sort((a, b) => a.b.days - b.b.days);
  const box = (t, l) => (l.length ? `<section class="sec"><h2>${t}</h2><div class="box">${l.join('')}</div></section>` : ''), near = people.filter((p) => !Mine.about(p.k).length).sort(closest).slice(0, 3);
  return `<div class="scroll"><div class="col home">${head('Reminders', due.length ? `${due.length} due` : all.length ? `${all.length} upcoming` : 'Nothing scheduled.', '<button type="button" class="btn main" data-do="remind" data-f="r-new">New reminder</button>')}
    ${due.length ? `<div class="need">${due.map(dueCard).join('')}</div>` : ''}
    ${box('This week', all.filter((r) => r.next < week).map(remRow))}${box('Later', all.filter((r) => r.next >= week).map(remRow))}
    ${near.length && all.length < 4 ? `<section class="sec"><h2>Keep in touch</h2><div class="box">${near.map((p) => `<div class="row flat">${av(p, 40)}<span class="w"><span class="t">Catch up with ${esc(label(p))}</span><span class="s">Every 2 weeks</span></span><button type="button" class="btn" data-do="touch" data-v="2weeks" data-k="${p.k}" data-f="kt-${p.k}">Add</button></div>`).join('')}</div></section>` : ''}
    ${box('Birthdays', cakes.map(({ p, b }) => cakeRow(p, b)))}
    <p class="fine">Reminders ring on this computer while Contacts is running. Missed ones wait here. Birthdays arrive as a Ting.</p></div></div>`;
}

/* ---------- Your page ---------- */
const LOOK = { all: 'globe', saved: 'users', trusted: 'shield', me: 'lock' };
const audBtn = (f) => { const x = Mine.item(f), l = Mine.level(x); return `<button type="button" class="aud" data-do="aud" data-v="${f}" data-f="aud-${f}" aria-label="${esc(l)}. Change who sees: ${fieldName(f).toLowerCase()}" title="Visible to: ${esc(l)}">${ic(x.to === 'me' && x.with.length ? 'eye' : LOOK[x.to], 16)}<span>${esc(l)}</span>${ic('down', 14)}</button>`; };
// A profile as someone sees it: yours in a preview, or theirs.
function pageCard(page, keep) {
  const url = /^https?:\/\/\S+$/i.test(page.link || '') ? page.link : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(page.link || '') ? `https://${page.link}` : '';
  const rows = ['ask', 'best', 'email', 'phone', 'bday', 'place', 'link'].filter((f) => page[f]).map((f) => line(fieldName(f), f === 'link' && url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(page.link)}</a>` : esc(Mine.words(f, page[f])), keep ? keep(f) : ''));
  if (page.silicons?.length) rows.push(line('Silicons', `<div class="chips">${page.silicons.map((x) => (typeof x === 'string' ? one(x) : { real: x.display_name, name: null, id: x.id, pfp: '', si: true })).map((p) => `<span class="chip" title="${esc(p.id)}">${av(p, 24)}<span>${esc(p.real)}</span></span>`).join('')}</div>`));
  return `${page.about ? `<p class="pabout">${esc(page.about)}</p>` : ''}${rows.length ? `<dl class="lines">${rows.join('')}</dl>` : ''}`;
}
function theirPage(p, first) {
  const page = S.pages[p.k]; if (!page || !Object.keys(page).some((f) => f !== 'headline')) return '';
  const keep = (f) => (['email', 'phone', 'bday'].includes(f) && saved(p) && !p[f] ? `<button type="button" class="btn" data-do="keep" data-v="${f}" data-f="keep-${f}">Save</button>` : ['link', 'place', 'ask', 'best'].includes(f) ? '' : `<button type="button" class="icb" data-do="copy" data-v="${esc(Mine.words(f, page[f]))}" aria-label="Copy ${fieldName(f).toLowerCase()}" title="Copy">${ic('copy', 16)}</button>`);
  return `<section class="sec theirs"><h2>${first}’s profile</h2>${pageCard(page, keep)}</section>` + (saved(p) ? '<h2 class="mineh">Saved by you</h2>' : '');
}
function mePage() {
  const me = mine(), who = view.as, p = who && who !== 'x' ? S.people[who] : null, first = p ? esc(label(p)) : 'someone new', people = P().filter(saved).sort((a, b) => label(a).localeCompare(label(b)));
  const pick = `<label class="as"><span>View as</span><select id="as" data-f="as"><option value="">You</option>${people.map((x) => `<option value="${x.k}" ${who === x.k ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}<option value="x" ${who === 'x' ? 'selected' : ''}>Someone new</option></select></label>`;
  const top = (line) => `<header class="ph">${backBtn}${av(me, 84)}<div class="who"><h1 tabindex="-1">${esc(S.me.display_name || S.me.id)}</h1>${line}</div>${pick}</header>`;
  if (who) {
    const page = Mine.for(who), hidden = Mine.filled().filter((f) => !(f in page));
    return `<article class="person" data-tab="about">${top(`${page.headline ? `<p class="hl">${esc(page.headline)}</p>` : ''}<div class="sub"><span>${esc(S.me.id)}</span></div>`)}
      <div class="new"><p><b>Viewing as ${first}</b>${S.example ? '' : 'Not online yet. '}${hidden.length ? `Hidden: ${esc(names(hidden.map((f) => fieldName(f).toLowerCase()), 9))}.` : 'Nothing hidden.'}</p><div class="acts">${p ? `<a class="btn" href="#p-${who}">Edit access</a>${Object.keys(page).length ? `<button type="button" class="btn main" data-do="draft" data-v="mine" data-k="${who}">Send to ${first}</button>` : ''}` : ''}<a class="btn" href="#me">Done</a></div></div>
      <div class="about seen">${Object.keys(page).some((f) => f !== 'headline') ? pageCard(page) : `<div class="hush">${ic('lock', 28)}<b>${page.headline ? 'No other details' : 'Name, picture and ID only'}</b><span>${p ? 'Edit access adds more.' : 'Visible to everyone on Team of Silicons.'}</span></div>`}</div></article>`;
  }
  const row = ([f, t, hint, , long, like]) => {
    const x = Mine.item(f), v = Mine.words(f, x.v);
    return `<div class="pf"><span class="dt">${t}</span><div class="dd">${f === 'silicons' ? `<span class="v">${faces(Mine.silicons(), 28)}<span>${esc(names(Mine.silicons().map(nameOf)))}</span></span>` : edit === f ? (f === 'bday' ? birthday({ bday: x.v }) : long ? `<textarea class="in" id="ed" data-k="${f}" maxlength="2000" aria-label="${t}" placeholder="${like}">${esc(x.v)}</textarea>` : `<input class="in" id="ed" data-k="${f}" maxlength="300" aria-label="${t}" placeholder="${like}" value="${esc(x.v)}">`) : `<button type="button" class="v ${x.v ? '' : 'blank'}" data-do="edit" data-v="${f}" data-f="e-${f}" aria-label="${x.v ? `Edit ${t.toLowerCase()}, ${esc(v)}` : `${hint}`}">${esc(v) || hint}</button>`}</div>${x.v || f === 'silicons' ? audBtn(f) : ''}</div>`;
  };
  const F = Mine.FIELDS, sis = Mine.silicons().length;
  return `<article class="person" data-tab="about">${top(`<div class="sub"><button type="button" data-do="copy" data-v="${esc(S.me.id)}" aria-label="Copy your ID">${esc(S.me.id)}${ic('copy', 14)}</button><a class="link" href="https://accounts.teamofsilicons.com" target="_blank" rel="noopener">Edit name and picture</a></div>`)}
    <div class="about"><section class="sec"><h2>About</h2><div class="pfs">${F.slice(0, 4).map(row).join('')}</div></section><section class="sec"><h2>Details</h2><div class="pfs">${F.slice(4, sis ? 10 : 9).map(row).join('')}</div></section>
    <p class="fine">Name, picture and ID come from Silicon Accounts and are visible to everyone.${S.example ? '' : ' Profiles aren’t online yet, so the rest stays on this computer until you send it.'}</p></div></article>`;
}
function preferences() {
  const lim = P().filter((p) => p.reach !== 'notify').sort((a, b) => label(a).localeCompare(label(b)));
  const O = [['notify', 'Notify', 'A Ting, the same as for contacts.'], ['quiet', 'Mute', 'Inbox only, no Ting.'], ['refuse', 'Refuse', 'The sender is told to ask to be added first.']];
  return `<div class="scroll"><div class="col"><header style="display:flex;align-items:center;gap:4px">${backBtn}<h1 tabindex="-1">Settings</h1></header>
    <section class="sec"><h2>Messages from new people</h2><div class="box" role="radiogroup" aria-label="Messages from new people">${O.map(([v, t, s]) => `<label class="opt"><input type="radio" name="unknown" value="${v}" ${S.unknown === v ? 'checked' : ''}><span><b>${t}</b><span>${s}</span></span></label>`).join('')}</div></section>
    <section class="sec"><h2>Muted and blocked</h2>${lim.length ? `<div class="box">${lim.map((p) => `<div class="row" style="background:none">${av(p)}<a class="w" href="${at(p)}"><span class="t">${esc(label(p))}</span><span class="s">${esc(p.id)}</span></a><select data-reach="${p.k}" data-f="s-${p.k}" aria-label="Notifications from ${esc(label(p))}">${Object.entries(REACH).map(([v, [t]]) => `<option value="${v}" ${p.reach === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`).join('')}</div>` : `<div class="box"><div class="info">${ic('bell')}<div><b>No one muted or blocked</b>Every contact can reach this inbox.</div></div></div>`}<p class="say">Contacts inbox only. DM and Ring have their own settings. To mute or block someone new, <button type="button" class="link" data-do="search">search by ID</button>.</p></section>
    <section class="sec"><h2>Notifications</h2><div class="box"><div class="info">${ic('mail')}<div><b>Unread messages</b>One Ting at 20:00, only if something is unread.</div></div><div class="info">${ic('cake')}<div><b>Birthdays</b>One Ting at midnight, on the day.</div></div><div class="info">${ic('alarm')}<div><b>Reminders</b>A Windows notification, while Contacts is running on this computer.</div></div><div class="info">${ic('clock')}<div><b>Timezone</b>${esc((S.timezone || 'UTC').replace(/_/g, ' '))}, from Silicon Accounts.</div><a class="btn" href="https://accounts.teamofsilicons.com" target="_blank" rel="noopener">Change</a></div></div><p class="say">Tings need a connection to Silicon Ting. <button type="button" class="link" data-do="tings">Reconnect</button></p></section>
    <section class="sec"><h2>Storage</h2><div class="box"><div class="info">${ic('globe')}<div><b>Team of Silicons</b>Contacts, notes, trust, messages, mutes and blocks. The same in every app that uses Contacts.</div></div><div class="info">${ic('lock')}<div><b>This computer only</b>Groups, reminders and your profile. Other apps don’t see these yet.</div></div></div></section></div></div>`;
}

/* ---------- Drawing ---------- */
const reading = () => view.page === 'person' && view.tab === 'messages' && document.visibilityState === 'visible';
const markRead = () => { if (reading() && S.people[view.k]?.loaded) Data.read(view.k); };
function draw(focusTitle) {
  const a = document.activeElement, f = a?.dataset?.f, id = a?.id, sel = ['body', 'hn', 'mb', 'pin-to'].includes(id) ? [a.selectionStart, a.selectionEnd] : null, tops = ['.person', '.about'].map((x) => $(x)?.scrollTop), same = $('#main').dataset.k === view.k;
  markRead();
  const p = view.page === 'person' && get(view.k), log0 = $('.log')?.scrollTop, n0 = $('#main').dataset.n;
  const g = view.page === 'group' && Mine.group(view.k), top = $('#main .scroll')?.scrollTop, was = $('#main').dataset.page;
  $('#main').innerHTML = p ? person(p) : g ? groupPage(g) : ({ preferences, inbox, groups: groupsPage, reminders: remindersPage, me: mePage, write: writePage }[view.page] || home)();
  if (was === view.page && top && $('#main .scroll')) $('#main .scroll').scrollTop = top;
  $('#main').dataset.page = view.page;
  Object.assign($('#main').dataset, { k: view.k || '', n: p ? p.msgs.length + p.out.length : '' });
  document.body.classList.toggle('open', !['home', 'inbox', 'groups'].includes(view.page));
  if (same) ['.person', '.about'].forEach((x, i) => { if (tops[i] && $(x)) $(x).scrollTop = tops[i]; });
  if ($('.log')) $('.log').scrollTop = same && n0 === String(p.msgs.length + p.out.length) && log0 != null ? log0 : 1e6;
  side(); shown = face(); if ($('.log')) $('.log').dataset.h = log(p);
  const ed = $('#ed');
  if (ed) { ed.focus(); ed.setSelectionRange && ed.type !== 'email' && ed.setSelectionRange(ed.value.length, ed.value.length); if (ed.dataset.k === 'name') ed.select(); }
  else if (edit === 'bday') $('#bm')?.focus();
  else if (typeof focusTitle === 'string') { const to = document.getElementById(focusTitle); to?.focus(); to?.setSelectionRange?.(to.value.length, to.value.length); }
  else if (focusTitle) ($('#main h1')?.closest('button') || $('#main h1'))?.focus({ preventScroll: true });
  else if (f || id) { const to = (f && $(`[data-f="${CSS.escape(f)}"]`)) || (id && document.getElementById(id)); if (to && to !== document.activeElement) { to.focus({ preventScroll: true }); if (sel) to.setSelectionRange(...sel); } }
}
function toast(text, undo, again) {
  clearTimeout(toastTimer); undoTo = undo || null; redo = again || null;
  $('#toast').innerHTML = `<div><span>${esc(text)}</span>${undo ? '<button type="button" data-do="undo">Undo</button>' : again ? '<button type="button" data-do="redo">Try again</button>' : ''}</div>`;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; undoTo = redo = null; }, again ? 30000 : undo ? 7000 : text.length > 50 ? 8000 : 2600);
}
// Every change is made at once and can be taken back, in place of asking first.
function change(text, fn) { const was = before || Data.snap(); before = null; fn(); toast(text, { was, now: Data.snap() }); draw(); Data.save(); }
// News from Contacts. What is being typed is left alone: only the list and the conversation are drawn again.
let shown = '';
const face = () => JSON.stringify([view.page === 'person' ? { ...S.people[view.k], msgs: 0, out: 0, un: view.tab === 'about' ? S.people[view.k].un : 0, last: 0, loaded: 0, more: 0, why: 0, asked: 0 } : [S.people, S.unknown], S.mine, S.pages[view.k]]);
let redo = null;
Data.changed = (failed, again) => {
  if (failed) { toast(failed, null, again); $('#toast').firstChild.classList.add('failed'); }
  if (!S.me || !$('#main').dataset.on) return;
  const now = face();
  if (now !== shown && !edit && !dlg.open && !menuFor && view.page !== 'write' && document.activeElement?.id !== 'as') { shown = now; draw(); }
  else {
    side(); const box = $('.log'), p = view.page === 'person' && get(view.k);
    if (box && p) { const html = log(p); if (box.dataset.h !== html) { const end = box.scrollHeight - box.scrollTop - box.clientHeight < 60, y = box.scrollTop; box.innerHTML = box.dataset.h = html; box.scrollTop = end ? 1e6 : y; } }
  }
  markRead();
};
async function route() {
  if (!S.me) return;
  const h = location.hash.slice(1), m = h.match(/^p-([A-Za-z0-9-]+?)(-messages)?$/), as = h.match(/^me-as-([A-Za-z0-9-]+)$/), stay = staying; staying = false;
  settle(); edit = null; Data.save(); closeMenu();
  if (m && !S.people[m[1]]) { const r = await Data.find(m[1]).catch(() => ({})); if (location.hash.slice(1) !== h) return; if (!r.k) toast('Contact not found'); }
  if (m && S.people[m[1]]) view = { page: 'person', k: m[1], tab: m[2] ? 'messages' : 'about' };
  else if (isGroup(h) && S.mine[h]) view = { page: 'group', k: h };
  else if (as && (as[1] === 'x' || S.people[as[1]])) view = { page: 'me', k: 'me', as: as[1] };
  else view = { page: { preferences: 'preferences', inbox: 'inbox', groups: 'groups', reminders: 'reminders', me: 'me', write: 'write' }[h] || 'home', ...(h === 'me' ? { k: 'me' } : {}) };
  S.list = { home: 'people', groups: 'groups', group: 'groups', inbox: 'messages', write: 'messages' }[view.page] || (view.tab === 'messages' ? 'messages' : S.list);
  if (view.page === 'write' && !picks.to) newPick('to', { groups: true, ids: true, wait: true, hint: 'Name, group or ID', on: () => (view.page === 'write' ? draw() : 0) });
  const focus = opening && ['body', 'mb', 'pin-to'].includes(opening) ? opening : !stay; if (view.page === 'person' && opening === 'bday') edit = opening;
  const { k, page } = view; if (page === 'person' && !S.people[k].last) S.people[k].loaded = true;
  opening = null; draw(focus); markRead();
  if (page === 'person') { Data.page(k); if (S.people[k].last) { await Data.loadThread(k); if (view.k === k) Data.changed(); } }
}
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

/* ---------- Editing in place ---------- */
let down = false, pending = null;
const flush = () => { const f = pending; pending = null; f?.(); };
// Whatever is being typed is kept before anything else happens, and one Undo takes back both.
function settle() {
  const ed = $('#ed'); if (!edit || !ed || !['person', 'me'].includes(view.page)) return;
  const f = ed.dataset.k, v = ed.value.trim(); if (view.page === 'me') { if (v !== Mine.item(f).v) Mine.setItem(f, { v }); } else if (v || f !== 'name') S.people[view.k][f] = v; edit = null;
}
function commit(k, field, raw) {
  if (k === 'me') { const v = raw.trim(); if (edit === field) edit = null; return v === Mine.item(field).v ? draw() : change(v ? `${fieldName(field)} saved. Visible to: ${Mine.level(Mine.item(field))}` : `${fieldName(field)} removed`, () => Mine.setItem(field, { v })); }
  const p = S.people[k], v = raw.trim(); if (edit === field) edit = null;
  if (v === (p[field] || '') || (field === 'name' && !v)) return draw();
  const t = { name: 'Name', note: 'Note', email: 'Email', phone: 'Phone' }[field];
  change(v ? `${t} saved` : `${t} removed`, () => { p[field] = v; });
}
document.addEventListener('pointerdown', () => { down = true; }, true);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => { down = false; flush(); }), true);
document.addEventListener('focusout', (e) => {
  if (e.target.id !== 'ed' || !e.target.isConnected || !edit) return;
  const { k } = view, field = e.target.dataset.k, v = e.target.value; pending = () => commit(k, field, v); if (!down) setTimeout(flush);
});

/* ---------- Small menus ---------- */
const mi = (icon, text, attrs, tag = 'button') => `<${tag} ${tag === 'a' ? 'target="_blank" rel="noopener"' : 'type="button"'} role="menuitem" ${attrs}>${icon ? ic(icon) : ''}<span>${text}</span></${tag}>`;
function openMenu(id, html) {
  const box = $('#menu'), b = document.querySelector(`[data-menu="${id}"]`); if (menuFor === id) return closeMenu(); closeMenu();
  box.innerHTML = html; box.hidden = false; menuFor = id; b.setAttribute('aria-expanded', true);
  const r = b.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, left = r.left + w + 8 > innerWidth ? r.right - w : r.left, top = r.bottom + h + 14 > innerHeight ? r.top - h - 6 : r.bottom + 6;
  Object.assign(box.style, { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` }); box.querySelector('a,button').focus({ preventScroll: true });
}
function closeMenu(focus) { if (!menuFor) return; const b = document.querySelector(`[data-menu="${menuFor}"]`); $('#menu').hidden = true; menuFor = ''; b?.setAttribute('aria-expanded', false); if (focus) b?.focus(); }
const inGroups = (k) => `${Mine.groups().map((g) => { const on = g.members.includes(k); return `<button type="button" role="menuitemcheckbox" aria-checked="${on}" data-do="togroup" data-v="${g.k}">${gav(g, 26)}<span>${esc(g.name)}</span>${on ? ic('check', 16) : ''}</button>`; }).join('')}${mi('plus', 'New group', 'data-do="newgroupwith"')}`;

/* ---------- Choosing people and groups ---------- */
// One field for all of it: who a message goes to, who is in a group, who a reminder is about, who sees something.
const picks = {};
const newPick = (id, o) => { picks[id] = { keys: [], q: '', groups: false, ids: false, one: false, hint: 'Name', on: null, ...o }; };
const pickIn = (id) => { const p = picks[id]; return `<div class="chips">${p.keys.map((k) => `<span class="chip">${pic(k, 24)}<span>${esc(nameOf(k))}</span><button type="button" data-do="unpick" data-p="${id}" data-v="${k}" aria-label="Remove ${esc(nameOf(k))}">${ic('x', 14)}</button></span>`).join('')}${p.one && p.keys.length ? '' : `<input class="pin" id="pin-${id}" data-p="${id}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="${p.hint}" placeholder="${p.keys.length ? 'Add another' : p.hint}" value="${esc(p.q)}">`}</div><div class="sug" hidden></div>`; };
const picker = (id) => `<div class="picker" id="pk-${id}">${pickIn(id)}</div>`;
function suggest(id, looked) {
  const p = picks[id], box = $(`#pk-${id} .sug`); if (!box) return;
  if (p.wait && !p.q.trim()) { box.hidden = true; return; }
  const q = p.q.trim().toLowerCase(), hit = (x) => `${x.name || ''} ${x.real || ''} ${x.id || ''}`.toLowerCase().includes(q), left = (x) => !p.keys.includes(x.k) && hit(x);
  const all = [...(p.groups ? Mine.groups().filter(left) : []), ...P().filter((x) => (saved(x) || (p.ids && q && x.id === q)) && left(x)).sort(closest)].slice(0, 6), isId = /^(c|si):.{2,}/.test(q);
  box.innerHTML = all.map((x) => `<button type="button" class="row" data-do="pick" data-p="${id}" data-v="${x.k}">${pic(x.k, 32)}<span class="w"><span class="t">${esc(nameOf(x.k))}</span><span class="s">${x.group ? sizes(x) : esc(x.id)}</span></span></button>`).join('') || (q ? `<p>${p.ids && isId ? { me: 'This is your own ID.', none: `No one has the ID ${esc(q)}.` }[looked] || `Searching for ${esc(q)}…` : p.ids ? 'Not in contacts. Enter a full ID, like c:maya.' : 'No match in contacts.'}</p>` : p.keys.length ? '' : '<p>No contacts to add yet.</p>');
  box.hidden = !box.innerHTML;
  if (p.ids && isId && !all.length && !looked) { clearTimeout(p.timer); p.timer = setTimeout(async () => { const r = await Data.find(q).catch(() => ({})); if (picks[id] === p && p.q.trim().toLowerCase() === q) suggest(id, r.me ? 'me' : r.k ? 'found' : 'none'); }, 350); }
}
function repick(id, focus = true) { const box = $(`#pk-${id}`); if (box) box.innerHTML = pickIn(id); picks[id].on?.(); if (focus) $(`#pin-${id}`)?.focus(); }
document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('pin')) suggest(e.target.dataset.p); for (const b of document.querySelectorAll('.sug:not([hidden])')) if (!b.closest('.picker').contains(e.target)) b.hidden = true; });
document.addEventListener('pointerdown', (e) => { for (const b of document.querySelectorAll('.sug:not([hidden])')) if (!b.closest('.picker').contains(e.target)) b.hidden = true; });

/* ---------- Dialogs ---------- */
const btns = (go, id = '', extra = '') => `<div class="btns">${extra}<button type="button" class="btn plain" data-do="close">Cancel</button><button class="btn main" ${id}>${go}</button></div>`;
function groupDialog(k, o = {}) {
  const g = k ? S.mine[k] : { name: '', note: '', members: [], ...o };
  newPick('in', { keys: g.members.filter((m) => S.people[m] && saved(S.people[m])), hint: 'Name' });
  ask(`<form id="grp" data-k="${k || ''}"><h2>${k ? 'Edit group' : 'New group'}</h2><label>Name<input class="in" id="gn" maxlength="100" autocomplete="off" placeholder="Family" value="${esc(g.name)}" ${o.focus ? '' : 'autofocus'}></label><div class="lab"><b>Members</b>${picker('in')}</div><label><span>Note <i>optional</i></span><input class="in" id="gt" maxlength="2000" autocomplete="off" value="${esc(g.note)}"></label>${btns(k ? 'Save' : 'Create group', `id="gs" ${g.name.trim() ? '' : 'disabled'}`)}</form>`);
  if (o.focus) $('#pin-in')?.focus();
}
let aud = null;
function audNow() {
  const x = { to: dlg.querySelector('[name=level]:checked').value, with: picks.with.keys, not: picks.not.keys }, all = Mine.audience(x), every = x.to === 'all';
  $('#seen').innerHTML = `${all.length ? faces(all, 30, 5) : `<span class="disc">${ic(x.to === 'all' ? 'globe' : 'lock', 16)}</span>`}<span>${all.length ? `Visible to ${every ? 'everyone, including ' : ''}${esc(names(all.map(nameOf)))}` : every ? 'Visible to everyone' : 'Visible to no one else'}</span>`;
}
function audDialog(field) {
  const x = Mine.item(field); aud = field;
  newPick('with', { keys: x.with.filter(nameOf), groups: true, hint: 'Name or group', on: audNow }); newPick('not', { keys: x.not.filter(nameOf), groups: true, hint: 'Name or group', on: audNow });
  ask(`<form id="aud"><h2>Who sees ${{ about: 'your bio', ask: 'what to ask about', best: 'how to reach you', silicons: 'your Silicons', phone: 'your phone number' }[field] || `your ${fieldName(field).toLowerCase()}`}</h2><div class="levels" role="radiogroup" aria-label="Who sees it">${Object.entries(Mine.LEVELS).map(([v, [t, d]]) => `<label><input type="radio" name="level" value="${v}" ${x.to === v ? 'checked' : ''}>${ic(LOOK[v], 19)}<b>${t}</b><small>${d}</small></label>`).join('')}</div>
    <details class="exc" ${picks.with.keys.length || picks.not.keys.length ? 'open' : ''}><summary>${ic('down', 15)}Exceptions</summary><div class="lab"><b>Always visible to</b>${picker('with')}</div><div class="lab"><b>Never visible to</b>${picker('not')}</div></details><div class="seenby" id="seen" aria-live="polite"></div>${btns('Save')}</form>`); audNow();
}
const inMs = (d, t) => { const [y, m, n] = d.split('-').map(Number), [h, i] = t.split(':').map(Number); return new Date(y, m - 1, n, h, i).getTime(); }, two = (n) => String(n).padStart(2, '0'), dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, hourOf = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const low = (t) => t.replace(/^T(oday|omorrow)/, 't$1'), workday = (days) => { const d = from(days, 10); if ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + (d.getDay() ? 2 : 1)); return d; };
const from = (days, h = 9) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h); }, QUICK = { hour: ['In an hour', () => new Date(Math.ceil((Date.now() + 36e5) / 3e5) * 3e5)], day: ['Tomorrow', () => from(1)], mon: ['Next Monday', () => from(((8 - new Date().getDay()) % 7) || 7)], two: ['In 2 weeks', () => from(14)] };
function remNow() {
  const k = picks.about.keys[0], n = $('#rt').value.trim(), at = $('#rd').value && $('#rh').value ? inMs($('#rd').value, $('#rh').value) : 0, old = $('#rem').dataset.start === String(at) && $('#rem').dataset.rep === $('#rr').value, late = at && at < Date.now() - 6e4 && !old && $('#rr').value === 'none';
  $('#them').hidden = !k; if (k) $('#tn').textContent = `${isGroup(k) ? 'Me and the group' : `Me and ${nameOf(k)}`}`;
  for (const b of dlg.querySelectorAll('[data-do=quick]')) b.setAttribute('aria-pressed', QUICK[b.dataset.v][1]().getTime() === at);
  const them = !!k && $('#them input[value=them]').checked;
  $('#rs').textContent = late ? 'This time has passed. Choose a later one.' : them ? `${isGroup(k) ? 'Each member gets' : `${nameOf(k)} gets`} a message in Contacts: “Reminder: ${n || '…'}”` : '';
  $('#rs').classList.toggle('err', !!late); $('#rok').disabled = !n || !at || !!late; if (!$('#rem').dataset.k) $('#rok').textContent = at && !late ? `Set for ${low(soon(at))}` : 'Set reminder';
}
function remDialog(k, o = {}) {
  const r = k ? S.mine[k] : { text: '', who: '', start: from(1).getTime(), repeat: 'none', them: false, ...o }, d = new Date(k ? r.later || r.at || r.start : r.start);
  newPick('about', { keys: r.who && nameOf(r.who) ? [r.who] : [], groups: true, one: true, hint: 'Name or group', on: remNow });
  ask(`<form id="rem" data-k="${k || ''}" data-start="${k ? r.start : ''}" data-rep="${r.repeat}"><h2>${k ? 'Edit reminder' : 'New reminder'}</h2><label>Remind me to<input class="in" id="rt" maxlength="500" autocomplete="off" autofocus placeholder="Send the notes" value="${esc(r.text)}"></label><div class="lab"><b>About <i>optional</i></b>${picker('about')}</div>
    <div class="lab"><b>When</b><div class="when3"><input class="in" type="date" id="rd" aria-label="Day" value="${dayOf(d)}"><input class="in" type="time" id="rh" aria-label="Time" value="${hourOf(d)}"><select class="in" id="rr" aria-label="Repeat">${Object.entries(Mine.REPEATS).map(([v, t]) => `<option value="${v}" ${r.repeat === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div class="chips">${Object.entries(QUICK).map(([v, [t]]) => `<button type="button" class="chip" data-do="quick" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="lab" id="them" role="radiogroup" aria-label="Goes to"><b>Goes to</b><div class="pair2"><label><input type="radio" name="them" value="me" ${r.them ? '' : 'checked'}><span>Only me</span></label><label><input type="radio" name="them" value="them" ${r.them ? 'checked' : ''}><span id="tn"></span></label></div></div><p id="rs" class="say" aria-live="polite"></p>
    ${btns(k ? 'Save' : 'Set reminder', 'id="rok"', k ? `<button type="button" class="btn plain bad lead0" data-do="droprem" data-v="${k}">Delete</button>` : '')}</form>`); remNow();
}
/* ---------- Introduce: two faces, one message, sent from the same place ---------- */
let meet = null;
const WHY = [['Same project', 'You’re working on the same thing.'], ['Good match', 'I think you’ll get along.'], ['Can help', 'You can help each other out.']];
// Public names and IDs only: your own names, notes and group names stay with you.
function meetText({ a, b }) {
  const id = (k) => `${S.people[k].real} (${S.people[k].id})`, g = [a, b].find(isGroup), one = g === a ? b : a;
  return g ? `Everyone, meet ${id(one)}. ${S.people[one].real}, meet ${names(Mine.everyone([g]).map(id), 99)}.` : `${S.people[a].real}, meet ${id(b)}. ${S.people[b].real}, meet ${id(a)}.`;
}
function meetOpen(k) { meet = { a: k || '', b: '', q: '', at: 'pick', just: '' }; ask('<form id="meet"></form>'); meetDraw(); }
const meetWho = () => {
  const q = meet.q.trim().toLowerCase(), set = meet.a || meet.b, g = isGroup(set), hit = (x) => !q || `${x.name || ''} ${x.real || ''} ${x.id || ''}`.toLowerCase().includes(q);
  return [...P().filter((p) => p.k !== set && p.reach !== 'block' && (saved(p) || (q && p.id === q)) && !(g && Mine.members(set).includes(p.k))).sort(closest), ...(g ? [] : Mine.groups().filter((x) => x.members.some((m) => m !== set) && !x.members.includes(set)))].filter(hit).slice(0, 12);
};
function meetList(looked) {
  const box = $('#mp'); if (!box) return; const m = meet, q = m.q.trim().toLowerCase(), all = meetWho(), id = /^(c|si):.{2,}/.test(q);
  box.innerHTML = all.map((x) => `<button type="button" data-do="meetpick" data-v="${x.k}" data-f="m-${x.k}">${pic(x.k, 56)}<span>${esc(nameOf(x.k))}</span></button>`).join('') || `<p class="say">${id ? { me: 'This is your own ID.', none: `No one has the ID ${esc(q)}.` }[looked] || `Searching for ${esc(q)}…` : q ? 'Not in contacts. Enter a full ID, like c:maya.' : 'Add another contact to introduce them.'}</p>`;
  if (id && !all.length && !looked) { clearTimeout(m.timer); m.timer = setTimeout(async () => { const r = await Data.find(q).catch(() => ({})); if (meet === m && m.q.trim().toLowerCase() === q) meetList(r.me ? 'me' : 'none'); }, 350); }
}
function meetDraw() {
  const { a, b, at, just } = meet, both = a && b, n = (k) => esc(nameOf(k)), sent = at === 'sent', to = both ? Mine.everyone([a, b]) : [];
  const slot = (k, s) => (k ? `<button type="button" class="slot ${just === s ? 'just' : ''}" data-do="meetclear" data-v="${s}" title="Change" aria-label="${n(k)}. Change" ${at === 'pick' || at === 'write' ? '' : 'disabled'}>${pic(k, 76)}<span>${n(k)}</span></button>` : `<span class="slot"><i class="hole">${ic('plus', 22)}</i><span>&nbsp;</span></span>`);
  const title = sent ? (meet.failed.length ? `Sent to ${meet.ok} of ${meet.to}` : 'Introduced') : both ? `Introduce ${n(a)} and ${n(b)}` : a || b ? `Introduce ${n(a || b)} to` : 'Introduce';
  $('#meet').className = `m-${at}`; $('#meet').innerHTML = `<h2 tabindex="-1">${title}</h2><div class="duo ${both ? 'both' : ''}">${slot(a, 'a')}<i class="join">${sent && !meet.failed.length ? ic('check', 18) : ''}</i>${slot(b, 'b')}</div>${
    sent ? `<p class="mid" role="status">${meet.failed.length ? `Not sent to ${esc(names(meet.failed.map(nameOf)))}. ${esc((S.people[meet.failed[0]].out.at(-1)?.why || '').replace(/^Not sent\. /, ''))}` : to.length > 2 ? `All ${to.length} have the message.` : `${n(a)} and ${n(b)} both have the message.`}</p><div class="btns">${meet.ok ? '<button type="button" class="btn plain" data-do="meetlater">Follow up in a week</button>' : ''}<button type="button" class="btn main" data-do="close">Done</button></div>`
    : both ? `<textarea class="in" id="mw" maxlength="10000" aria-label="Message">${esc(meet.text)}</textarea><div class="chips">${WHY.map(([t], i) => `<button type="button" class="chip" data-do="meetwhy" data-v="${i}" aria-pressed="${meet.why === i}">${t}</button>`).join('')}</div><div class="foots"><span>${to.length > 2 ? `Goes to all ${to.length}` : 'Goes to both'}, in Contacts</span><button type="button" class="btn plain" data-do="close">Cancel</button><button class="btn main" id="ms2" ${to.length > 1 && meet.text.trim() && at === 'write' ? '' : 'disabled'}>${at === 'sending' ? 'Sending…' : 'Send'}</button></div>`
    : `<input class="in" id="mq" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Name or ID" placeholder="Name or ID" value="${esc(meet.q)}"><div class="pals" id="mp"></div>`}`;
  meet.just = ''; if (!both) meetList();
  const to0 = sent ? $('#meet .main') : both ? (at === 'write' ? $('#mw') : null) : touch.matches ? $('#meet h2') : $('#mq'); to0?.focus({ preventScroll: true }); if (both && !sent) $('#mw').setSelectionRange(meet.text.length, meet.text.length);
}
async function meetSend() {
  const m = meet, to = Mine.everyone([m.a, m.b]), body = m.text.trim(); if (m.at !== 'write' || to.length < 2 || !body) return;
  m.at = 'sending'; m.to = to.length; $('#ms2').disabled = true; $('#ms2').textContent = 'Sending…';
  m.ok = await Data.sendAll(to, body); m.failed = to.filter((k) => S.people[k].out.some((o) => o.body === body && o.state === 'failed')); m.at = 'sent';
  if (meet === m && dlg.open && $('#meet')) meetDraw(); else if (m.failed.length) Data.changed(`Sent to ${m.ok} of ${m.to}. Unsent copies are in each conversation, ready to retry.`); else toast('Introduced');
}
function ask(html) { dlg.innerHTML = html; dlg.showModal(); }
function addDialog() {
  ask(`<form id="addf"><h2>Add contact</h2><label>ID<input class="in" id="aid" placeholder="c:maya or si:relay" autocomplete="off" autocapitalize="none" spellcheck="false" autofocus></label><div id="got" style="display:grid;gap:14px" aria-live="polite"><p>c: for a Carbon, si: for a Silicon.</p></div><div class="btns" id="ab"><button type="button" class="btn plain" data-do="close">Cancel</button><button class="btn main" disabled>Save contact</button></div></form>`);
}
let addTimer;
function lookup(v) {
  const id = v.trim().toLowerCase(); clearTimeout(addTimer); show(id, /^(c|si):.{2,}/.test(id) ? 'looking' : '');
  if (/^(c|si):.{2,}/.test(id)) addTimer = setTimeout(async () => { const r = await Data.find(id).catch(() => ({ failed: true })); if ($('#aid')?.value.trim().toLowerCase() === id) show(id, r.me ? 'me' : r.failed ? 'failed' : 'none'); }, 350);
}
function show(id, state) {
  const p = P().find((x) => x.id === id), acts = (h) => { $('#ab').innerHTML = `<button type="button" class="btn plain" data-do="close">Cancel</button>${h}`; }, off = '<button class="btn main" disabled>Save contact</button>';
  if (!p) { $('#got').innerHTML = state ? `<p>${{ looking: `Searching for ${esc(id)}…`, me: 'This is your own ID.', failed: 'Search failed. Check the connection, then try again.' }[state] || `No one has the ID ${esc(id)}.`}</p>` : '<p>c: for a Carbon, si: for a Silicon.</p>'; return acts(off); }
  const card = `<div class="got">${av(p, 44)}<span class="w"><span class="t">${esc(label(p))}</span><span class="s">${esc(p.id)} · ${esc(kind(p))}</span></span></div>`;
  if (saved(p)) { $('#got').innerHTML = `${card}<p>Already in contacts.</p>`; return acts(`<button type="button" class="btn main" data-do="open" data-k="${p.k}">Open</button>`); }
  $('#got').innerHTML = `${card}<label>Name<input class="in" id="an" maxlength="200" value="${esc(p.real)}"></label><label><span>Note <i>optional</i></span><textarea class="in" id="at" maxlength="10000" placeholder="${p.si ? 'What this Silicon does, when to ask' : 'How you met, what to remember'}"></textarea></label>`;
  acts(`<button class="btn main" data-k="${p.k}" id="aok">Save contact</button>`);
}

/* ---------- Actions ---------- */
function choose(k) {
  const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp';
  f.onchange = async () => { if (!f.files[0]) return; toast('Uploading photo…'); try { const id = await Data.photo(f.files[0]); change('Photo updated', () => { S.people[k].photo = id; }); } catch (e) { Data.changed(`Photo not added. ${e.message}`); } };
  f.click();
}
const DO = {
  add: addDialog, close: () => dlg.close(), home: () => go(TABS[S.list]), stop: () => { edit = null; draw(); },
  list: (v) => { S.list = v; S.q = $('#q').value = ''; staying = true; go(TABS[v]); $(`[data-f="l-${v}"]`)?.focus(); }, kind: (v) => { S.kind = v; side(); $(`[data-f="k-${v}"]`).focus(); },
  search: () => { if (phone.matches && document.body.classList.contains('open')) go(TABS[S.list]); setTimeout(() => { $('#q').value = S.q = ''; $('#q').focus(); }, 60); },
  edit: (v) => { if (redo) { clearTimeout(toastTimer); redo = null; $('#toast').innerHTML = ''; } edit = v; draw(); },
  reach: (v, k) => { const p = get(k); if (p.reach === v) return draw(); change({ notify: `Notifications on for ${label(p)}`, quiet: `${label(p)} muted`, block: `${label(p)} blocked` }[v], () => { S.people[k].reach = v; }); },
  trust: (v, k) => { const p = S.people[k]; if (v === (p.trust > 2 ? 'own' : String(p.trust))) return draw(); change(`Trust set to ${{ 1: 'Contact', 2: 'Trusted', own: 'Custom' }[v]}`, () => { p.trust = v === 'own' ? 3 : +v; }); },
  save: (v, k) => { const p = S.people[k]; change(`${p.real} added`, () => { Object.assign(p, { name: p.real, trust: 1, reach: p.reach === 'block' ? 'notify' : p.reach, note: '' }); }); if (view.page === 'home') go(at({ k })); else $('[data-f=e-note]')?.focus({ preventScroll: true }); },
  allread: () => Data.readAll().then(() => { toast('All marked read'); Data.changed(); }, (e) => Data.changed(`Not marked read. ${e.message}`)),
  resend: (v, k) => Data.send(k, S.people[k].out.find((o) => o.key === v)), drop: (v, k) => { Data.drop(k, v); Data.changed(); },
  reload: (v, k) => Data.loadThread(k).then(() => Data.changed()),
  older: async (v, k) => { const box = $('.log'), h = box.scrollHeight; await Data.loadThread(k, true); if (view.k !== k) return; const p = get(k); $('.log').innerHTML = $('.log').dataset.h = log(p); $('#main').dataset.n = p.msgs.length + p.out.length; $('.log').scrollTop = $('.log').scrollHeight - h; markRead(); },
  tings: () => Data.tings().then(() => toast('Connected to Ting'), (e) => Data.changed(`Ting didn’t connect. ${e.message}`)),
  signout: async () => { try { await Data.leave(); location.replace('/'); } catch (e) { Data.changed(`Still signed in. ${e.message}`); } },
  own: (v, k) => { dlg.close(); change('Original picture restored', () => { S.people[k].photo = null; }); }, choose: (v, k) => { dlg.close(); choose(k); },
  copy: (v) => { navigator.clipboard?.writeText(v).then(() => toast(`Copied ${v}`), () => toast('The browser blocked copying')); },
  nobday: (v, k) => { edit = null; change('Birthday removed', () => { if (k === 'me') Mine.setItem('bday', { v: null }); else S.people[k].bday = null; }); },
  photo: (v, k) => (S.people[k].photo ? ask(`<form><h2>Photo of ${esc(label(get(k)))}</h2><p>A photo set here is visible only to you.</p><div class="btns"><button type="button" class="btn plain" data-do="close">Cancel</button><button type="button" class="btn" data-do="own" data-k="${k}">Use original</button><button type="button" class="btn main" data-do="choose" data-k="${k}">Choose another</button></div></form>`) : choose(k)),
  remove: (v, k) => { const n = esc(label(get(k))); ask(`<form id="rm"><h2>Remove ${n}?</h2><div class="ss"><div><h3>Removed</h3><ul><li>Name, photo and note</li><li>Trust and details</li><li>Groups and reminders</li></ul></div><div><h3>Kept</h3><ul><li>Messages, here and in DM</li><li>Mute and block settings</li></ul></div></div><p>${n} isn’t notified.</p><div class="btns"><button type="button" class="btn plain" data-do="close">Cancel</button><button class="btn sure" data-k="${k}">Remove</button></div></form>`); },
  delmsg: (v, k) => ask(`<form id="dm"><h2>Delete this message?</h2><p>Removed from your history only. ${esc(label(get(k)))} keeps a copy.</p><div class="btns"><button type="button" class="btn plain" data-do="close">Cancel</button><button class="btn sure" data-k="${k}" data-i="${v}">Delete</button></div></form>`),
  open: (v, k) => { dlg.close(); go(at({ k })); },
  skip: () => { hint.skip.add(hint.k); hint.k = hint.v = ''; draw(); $('#hn')?.focus(); },
  addbday: (v, k) => { opening = 'bday'; go(at({ k })); },
  // DM's link to a chat works once there is one. The first time, its New window takes a pasted ID.
  newdm: async (v) => { let ok = true; try { await navigator.clipboard.writeText(v); } catch { ok = false; } toast(ok ? `Copied ${v}. Paste it in DM’s New window.` : `Enter ${v} in DM’s New window.`); window.open(`${DM}?new=1`, '_blank', 'noopener'); },
  redo: () => { const f = redo; if (!f) return; f(); toast('Retrying…'); draw(); Data.save(); },
  undo: () => { if (!undoTo) return; Data.back(undoTo.was, undoTo.now); edit = null; toast('Undone'); draw(); Data.save(); },
  menu: () => openMenu('me', mi('user', 'Silicon Accounts', 'href="https://accounts.teamofsilicons.com"', 'a') + mi('code', 'Developer API', 'href="https://contacts.teamofsilicons.com/docs/api.md"', 'a') + mi('out', 'Sign out', 'data-do="signout"')),
  new: () => openMenu('new', mi('user', 'Contact', 'data-do="add"') + mi('users', 'Group', 'data-do="newgroup"') + mi('mail', 'Message', 'data-do="write"') + mi('meet', 'Introduction', 'data-do="intro" data-v="new"') + mi('alarm', 'Reminder', 'data-do="remind"')),
  with: (v, k) => { const p = get(k); openMenu('with', mi('folder', 'Files in Briefcase', `href="https://briefcase.teamofsilicons.com/shared?from=${encodeURIComponent(k)}" data-f="a-files"`, 'a') + mi('chat', 'New chat in DM', `data-do="newdm" data-v="${esc(p.id)}"`) + (saved(p) ? mi('trash', 'Remove contact', 'data-do="remove" class="bad"') : '')); },
  withall: () => openMenu('withall', mi('pencil', 'Edit group', 'data-do="editgroup"') + mi('trash', 'Delete group', 'data-do="dropgroup" class="bad"')),
  sharing: (v, k) => { sharingOf = sharingOf === k ? '' : k; draw(); },
  // Inbox
  write: (v) => compose(S.people[v] || isGroup(v) ? [v] : []), message: () => { opening = 'body'; if (view.tab === 'messages') { opening = null; $('#body')?.focus(); } },
  draft: (v, k) => draft(k, v === 'mine' ? Mine.letter(k) || `You can reach me here, or by my ID, ${S.me.id}.` : `Hi ${S.people[k].si ? label(S.people[k]) : label(S.people[k]).split(' ')[0]}, `),
  askfor: (v, k) => { const p = S.people[k], need = [['email', 'email'], ['phone', 'phone number'], ['bday', 'birthday']].filter(([f]) => !p[f]).map((x) => x[1]); draft(k, `Hi ${label(p).split(' ')[0]}, could you send me your ${names(need.length ? need : ['details'])}? I’d like to keep ${need.length === 1 ? 'it' : 'them'} in my contacts.`); },
  ring: async (v) => { let ok = true; try { await navigator.clipboard.writeText(v); } catch { ok = false; } toast(ok ? `Copied ${v}. Paste it in Ring to call.` : `Call ${v} in Ring.`); window.open('https://ring.teamofsilicons.com', '_blank', 'noopener'); },
  intro: (v, k) => meetOpen(v === 'new' ? '' : k),
  meetpick: (v) => { const s = meet.a ? 'b' : 'a'; Object.assign(meet, { [s]: v, q: '', just: s }); if (meet.a && meet.b) Object.assign(meet, { at: 'write', text: meetText(meet), why: null }); meetDraw(); },
  meetclear: (v) => { Object.assign(meet, { [v]: '', q: '', at: 'pick' }); meetDraw(); },
  // One reason at a time, added after whatever you wrote. Pressing it again takes it back.
  meetwhy: (v) => { const i = +v, on = meet.why !== i; let t = meet.text; if (meet.why !== null) t = t.replace(`${WHY[meet.why][1]}`, '').trimEnd(); meet.text = on ? `${t.trimEnd()} ${WHY[i][1]}` : t; meet.why = on ? i : null; meetDraw(); $(`[data-do=meetwhy][data-v="${i}"]`).focus(); },
  meetlater: () => { const a = isGroup(meet.a) ? meet.b : meet.a, b = a === meet.a ? meet.b : meet.a, at = workday(7); dlg.close(); change(`Follow-up set for ${low(soon(at.getTime()))}`, () => { S.mine[Mine.id('r')] = { text: `Ask ${nameOf(a)} how it went with ${nameOf(b)}`, who: a, start: at.getTime(), repeat: 'none', them: false, later: null, due: null }; }); },
  // Groups
  newgroup: (v) => { const st = v ? starts()[+v] : null; groupDialog('', st ? { name: st[0], members: st[1].map((p) => p.k) } : {}); }, newgroupwith: (v, k) => groupDialog('', { members: [k] }),
  editgroup: (v, k) => groupDialog(k, { focus: v === 'add' }), ingroups: (v, k) => openMenu('ingroups', inGroups(k)),
  togroup: (v, k) => { const g = S.mine[v], on = g.members.includes(k); change(on ? `Removed from ${g.name}` : `Added to ${g.name}`, () => { S.mine[v] = { ...g, members: on ? g.members.filter((m) => m !== k) : [...g.members, k] }; }); },
  outof: (v, k) => { const g = S.mine[k]; change(`${nameOf(v)} removed from ${g.name}`, () => { S.mine[k] = { ...g, members: g.members.filter((m) => m !== v) }; }); },
  dropgroup: (v, k) => { change(`${nameOf(k)} deleted`, () => Mine.forget(k)); go('#groups'); },
  greach: (v, k) => change(v === 'quiet' ? `${nameOf(k)} muted` : `Notifications on for ${nameOf(k)}`, () => { for (const m of Mine.members(k)) if (S.people[m].reach !== 'block') S.people[m].reach = v; }),
  pick: (v, k, b) => { const p = picks[b.dataset.p]; p.q = ''; p.keys = p.one ? [v] : [...p.keys, v]; repick(b.dataset.p); }, unpick: (v, k, b) => { const p = picks[b.dataset.p]; p.keys = p.keys.filter((x) => x !== v); repick(b.dataset.p); },
  // Your page
  aud: (v) => audDialog(v), as: (v) => go(`#me-as-${v}`),
  see: (v, k) => { const x = Mine.item(v), size = isGroup(k) ? Mine.members(k).length : 1, on = Mine.seen(x, k) < size; change(`${fieldName(v)} ${on ? 'visible to' : 'hidden from'} ${nameOf(k)}`, () => Mine.show(v, k, on)); },
  keep: (v, k) => change(`${fieldName(v)} saved`, () => { S.people[k][v] = S.pages[k][v]; }),
  // Reminders
  remind: (v) => remDialog('', v && (S.people[v] || isGroup(v)) ? { who: v } : {}), editrem: (v) => remDialog(v), quick: (v) => { const d = QUICK[v][1](); $('#rd').value = dayOf(d); $('#rh').value = hourOf(d); remNow(); },
  touch: (v, k) => { const d = workday(v === 'month' ? 30 : 14); change(`Catch-up set for ${low(soon(d.getTime()))}`, () => { S.mine[Mine.id('r')] = { text: `Catch up with ${nameOf(k)}`, who: k, start: d.getTime(), repeat: v, them: false, later: null, due: null }; }); },
  done: (v) => { const r = S.mine[v], again = r.at; change(again ? `Done. Next: ${low(soon(again))}` : 'Done', () => { if (again) S.mine[v] = { ...r, due: null }; else delete S.mine[v]; }); },
  later: (v, k, b) => { const t = b.dataset.n === 'hour' ? Date.now() + 36e5 : from(1).getTime(); change(`Moved to ${low(soon(t))}`, () => { S.mine[v] = { ...S.mine[v], due: null, later: t }; }); },
  droprem: (v) => { dlg.close(); change('Reminder deleted', () => { delete S.mine[v]; }); }, latesend: (v) => { toast('Sending…'); Data.late(v).then(() => { toast('Sent'); Data.changed(); }, (e) => Data.changed(`Not sent. ${e.message}`)); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (menuFor && b?.dataset.menu !== menuFor) closeMenu();
  if (e.target === dlg) dlg.close();
  if (b) { if ($('#ed') && b.dataset.do !== 'undo') { before = Data.snap(); settle(); } DO[b.dataset.do](b.dataset.v, b.dataset.k || view.k, b); before = null; Data.save(); }
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); const k = e.submitter?.dataset.k, f = e.target.id;
  if (f === 'write') { const v = $('#body').value.trim(); if (!v) return; S.drafts[view.k] = ''; $('#body').value = ''; $('#write button').disabled = true; Data.send(view.k, { key: crypto.randomUUID(), body: v, state: 'sending', why: '' }); $('.log').scrollTop = 1e6; $('#body').focus(); }
  if (f === 'bd') { const m = +$('#bm').value, d = +$('#bdd').value, y = +$('#by').value || null, ok = m && d && new Date(y || 2000, m - 1, d).getMonth() === m - 1; if (!ok) { $('#be').hidden = false; $('#be').textContent = 'This date doesn’t exist.'; return; } edit = null; change('Birthday saved', () => { if (view.k === 'me') Mine.setItem('bday', { v: [m, d, y] }); else S.people[view.k].bday = [m, d, y]; }); }
  if (f === 'addf' && k) { const n = $('#an').value.trim() || S.people[k].real, note = $('#at').value.trim(); dlg.close(); change(`${n} added`, () => Object.assign(S.people[k], { name: n, note, trust: 1 })); go(at({ k })); }
  if (f === 'hint') { const v = hint.v; if (v.trim()) { const on = hint.k; hint.k = hint.v = ''; commit(on, 'note', v); $('#hn')?.focus(); } }
  if (f === 'rm') { const n = label(get(k)); dlg.close(); change(`${n} removed`, () => Object.assign(S.people[k], { name: null, note: '', trust: 0, email: '', phone: '', bday: null, photo: null }) && Mine.forget(k)); go('#home'); }
  if (f === 'mail') { const to = toAll(), body = mail.trim(); if (!to.length || !body) return; mail = ''; picks.to.keys = [];
    if (to.length === 1) { Data.send(to[0], { key: crypto.randomUUID(), body, state: 'sending', why: '' }); go(`#p-${to[0]}-messages`); }
    else { go('#inbox'); toast(`Sending to ${to.length}…`); Data.sendAll(to, body).then((ok) => (ok === to.length ? toast(`Sent to ${ok}`) : Data.changed(`Sent to ${ok} of ${to.length}. Unsent copies are in each conversation, ready to retry.`))); } }
  if (f === 'grp') { const old = e.target.dataset.k, name = $('#gn').value.trim(), id = old || Mine.id('g'); if (!name) return; dlg.close(); change(old ? 'Group saved' : `${name} created`, () => { S.mine[id] = { name, note: $('#gt').value.trim(), members: [...picks.in.keys] }; }); if (!old && view.page !== 'person') go(`#${id}`); }
  if (f === 'aud') { const x = Mine.item(aud), to = dlg.querySelector('[name=level]:checked').value, hid = (l) => l.filter((w) => !nameOf(w)); dlg.close(); const next = { to, with: [...picks.with.keys], not: [...hid(x.not), ...picks.not.keys] }; change(`Visible to: ${Mine.level({ ...x, ...next })}`, () => Mine.setItem(aud, next)); }
  if (f === 'rem') {
    const old = e.target.dataset.k, id = old || Mine.id('r'), had = S.mine[id], who = picks.about.keys[0] || '', at = inMs($('#rd').value, $('#rh').value), repeat = $('#rr').value, same = had && repeat === had.repeat && at === (had.later || had.at || had.start);
    const r = { ...had, text: $('#rt').value.trim(), who, repeat, them: !!who && $('#them input[value=them]').checked, ...(same ? {} : { start: at, later: null, due: null }) }; if (!same) delete r.at;
    dlg.close(); change(old ? 'Reminder saved' : `Reminder set for ${low(soon(at))}`, () => { S.mine[id] = r; });
  }
  if (f === 'meet') { if (meet.a && meet.b) meetSend(); else $('#mp button')?.click(); }
  if (f === 'dm') { dlg.close(); Data.remove(k, e.submitter.dataset.i).then(() => { toast('Message deleted'); Data.changed(); }, (x) => Data.changed(`Not deleted. ${x.message}`)); }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; search(); }
  if (t.id === 'aid') lookup(t.value);
  if (t.classList.contains('pin')) { picks[t.dataset.p].q = t.value; suggest(t.dataset.p); }
  if (t.id === 'mb') { mail = t.value; mailNow(); }
  if (t.id === 'mq') { meet.q = t.value; meetList(); }
  if (t.id === 'mw') { meet.text = t.value; $('#ms2').disabled = !t.value.trim(); }
  if (t.id === 'gn') $('#gs').disabled = !t.value.trim();
  if (t.closest('#rem') && !t.classList.contains('pin')) remNow();
  if (t.name === 'level') audNow();
  if (t.id === 'hn') { hint.v = t.value; t.form.querySelector('.main').disabled = !t.value.trim(); }
  if (t.id === 'body') { S.drafts[view.k] = t.value; t.closest('form').querySelector('button').disabled = !t.value.trim(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'unknown') change('Saved', () => { S.unknown = t.value; });
  if (t.id === 'as') go(t.value ? `#me-as-${t.value}` : '#me');
  if (t.dataset.reach) DO.reach(t.value, t.dataset.reach);
  if (t.id === 'lvl') { const n = Math.min(255, Math.max(3, Math.round(+t.value) || 3)), { k } = view; change(`Trust set to ${n}`, () => { S.people[k].trust = n; }); }
});
document.addEventListener('keydown', (e) => {
  const t = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (t.id === 'ed') { if (e.key === 'Escape') { edit = null; draw(); } if (e.key === 'Enter' && (t.tagName === 'INPUT' || e.ctrlKey || e.metaKey)) { e.preventDefault(); const { k } = view, f = t.dataset.k, v = t.value; edit = null; commit(k, f, v); $(`[data-f="e-${f}"]`)?.focus(); } return; }
  if (t.id === 'body' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch.matches) { e.preventDefault(); t.form.requestSubmit(); return; }
  if (t.classList?.contains('pin')) {
    const id = t.dataset.p, p = picks[id], sug = $(`#pk-${id} .sug`), first = sug.querySelector('button');
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!sug.hidden && first && (p.q.trim() || p.keys.length === 0)) first.click(); return; }
    if (e.key === 'Backspace' && !t.value && p.keys.length) { e.preventDefault(); p.keys = p.keys.slice(0, -1); repick(id); return; }
    if (e.key === 'ArrowDown' && first) { e.preventDefault(); first.focus(); return; }
    if (e.key === 'Escape' && !sug.hidden) { e.preventDefault(); sug.hidden = true; return; }
  }
  if (step && t.closest?.('.sug, #menu')) { const all = [...t.closest('.sug, #menu').querySelectorAll('a,button')], i = all.indexOf(t) + step; e.preventDefault(); (i < 0 && t.closest('.sug') ? t.closest('.picker').querySelector('.pin') : all[(i + all.length) % all.length])?.focus(); return; }
  if (['mb', 'mw'].includes(t.id) && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); t.form.requestSubmit(); return; }
  if (e.key === 'Escape') { if (menuFor) closeMenu(true); else if (t.id === 'q') { t.value = S.q = ''; side(); } }
  if (e.key === '/' && !typing && !dlg.open) { e.preventDefault(); DO.search(); }
  if (step && (t.id === 'q' || t.closest?.('#list .row'))) { const rows = [...document.querySelectorAll('#list .row')], i = rows.indexOf(t) + step; e.preventDefault(); (i < 0 ? $('#q') : rows[Math.min(i, rows.length - 1)])?.focus(); }
  if (e.key === 'Enter' && t.id === 'q') document.querySelector('#list .row')?.click();
  if (t.role === 'radio' || t.getAttribute?.('role') === 'radio') { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s && t.tagName === 'BUTTON') { e.preventDefault(); const all = [...t.parentNode.children]; all[(all.indexOf(t) + s + all.length) % all.length].focus(); } }
});

/* ---------- Start ---------- */
$('#add').innerHTML = ic('plus', 16) + 'New'; Object.assign($('#add').dataset, { do: 'new', menu: 'new' }); $('#add').setAttribute('aria-haspopup', 'menu'); $('#add').setAttribute('aria-expanded', false); $('#glass').innerHTML = ic('search', 16);
addEventListener('hashchange', route);

/* ---------- Signing in, starting, staying up to date ---------- */
function gate(title, text, action) { S.me = null; document.body.classList.add('gate'); delete $('#main').dataset.on; $('#main').innerHTML = `<div class="hello">${shapes}<h1 tabindex="-1">${title}</h1><p>${text}</p>${action}</div>`; document.title = 'Contacts'; }
const signIn = (text = 'Every Carbon and Silicon you know, in one place.') => gate('Contacts', text, '<a class="btn main" href="/auth/start">Continue with Silicon Accounts</a>');
Data.signedOut = () => signIn('Signed out. Sign in to open your contacts.');
let checked = 0, asking = false;
async function news() {
  if (!S.me || asking || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const { k } = view, was = S.people[k]?.last?.id, full = Date.now() - checked > 60_000;
    const rang = new Set(Mine.due().map((r) => r.k + r.due));
    await Promise.all([Data.loadTalks(), Data.loadMine(), full && Data.loadPeople()]); for (const r of Mine.due()) if (!rang.has(r.k + r.due)) toast(r.text); if (full) checked = Date.now();
    // Read marks on what you sent arrive with the conversation, so an open one is looked at once a minute too.
    if (view.page === 'person' && view.k === k && S.people[k]?.last && (full || S.people[k]?.last?.id !== was)) await Data.loadThread(k);
    Data.changed(); Data.custodians();
  } catch { /* the next look tries again */ } finally { asking = false; }
}
async function start() {
  const said = new URLSearchParams(location.search).get('signin'); if (said) history.replaceState(null, '', '/' + location.hash);
  try {
    const s = await Data.session(); S.example = !!s.example; document.body.classList.toggle('example', S.example);
    if (!s.ready) return gate('Setup needed', 'Add an Interface ID to config.json, then open Contacts again.', '');
    if (!s.signedIn) return signIn({ denied: 'Access wasn’t allowed. Contacts needs it to open.', expired: 'The sign-in timed out. Try again.', failed: 'Silicon Accounts didn’t finish the sign-in. Try again.' }[said]);
    await Data.start(); checked = Date.now(); document.body.classList.remove('gate'); $('#main').dataset.on = '1'; await route(); Data.custodians();
  } catch (e) { if (e.status !== 401) gate('Contacts didn’t open', esc(e.message), '<button type="button" class="btn main" data-do="again">Try again</button>'); }
}
DO.again = () => location.reload();
setInterval(news, 5000); document.addEventListener('visibilitychange', () => { checked = Math.min(checked, Date.now() - 50_000); news(); markRead(); });
addEventListener('beforeunload', (e) => { if (Data.saving()) e.preventDefault(); });
start();
}
