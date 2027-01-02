// What Team of Silicons has no place for yet: your groups, your page with who sees what, and your reminders.
// They are kept on this computer, one file per account in .data/, as small items the page saves one by one:
//   page        your page: { field: { v, to, with, not } }
//   g-<id>      a group: { name, note, members }
//   r-<id>      a reminder: { text, who, start, repeat, them } and, kept by this file: at, due, sent, rung
// A reminder rings here when its time comes. If others should get it too, it goes to them as a Contacts message.
import fs from 'node:fs';
import path from 'node:path';

const LATE = 10 * 60_000, SLACK = 120_000, DAY = 864e5;
export const REPEATS = ['none', 'day', 'weekday', 'week', '2weeks', 'month', 'year'];
const LEVELS = ['all', 'saved', 'trusted', 'me'], FIELDS = ['headline', 'about', 'ask', 'best', 'email', 'phone', 'bday', 'place', 'link', 'silicons'];
const KEY = /^(page|[gr]-[a-z0-9-]{6,40})$/, WHO = /^[A-Za-z0-9-]{1,64}$/;

// The next time after `after`. Always counted from the first one, so the 31st stays the 31st after a short month.
export function next(start, repeat, after) {
  if (repeat === 'none') return start > after ? start : null;
  if (start > after) return start;
  const s = new Date(start), size = { day: 1, weekday: 1, week: 7, '2weeks': 14, month: 28, year: 365 }[repeat];
  // Starts counting a little before `after`, so a reminder from years ago takes no longer than a new one.
  let n = Math.max(0, Math.floor((after - start) / DAY / (repeat === 'month' ? 31 : repeat === 'year' ? 366 : size)) - 2);
  for (;; n++) {
    let d;
    if (repeat === 'month' || repeat === 'year') {
      const m = s.getMonth() + (repeat === 'month' ? n : n * 12), last = new Date(s.getFullYear(), m + 1, 0).getDate();
      d = new Date(s.getFullYear(), m, Math.min(s.getDate(), last), s.getHours(), s.getMinutes());
    } else d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + n * size, s.getHours(), s.getMinutes());
    if (d.getTime() > after && !(repeat === 'weekday' && [0, 6].includes(d.getDay()))) return d.getTime();
  }
}

class Wrong extends Error {}
const text = (v, most, what, need) => { if (typeof v !== 'string' || [...v].length > most || (need && !v.trim())) throw new Wrong(`${what} ${need ? `needs 1 to ${most}` : `can have up to ${most}`} characters.`); return v.trim(); };
const list = (v) => { if (!Array.isArray(v) || v.length > 500 || v.some((x) => typeof x !== 'string' || !WHO.test(x))) throw new Wrong('The member list isn’t valid.'); return [...new Set(v)]; };
const time = (v) => (Number.isFinite(v) && v > 0 && v < 1e14 ? Math.round(v) : null);

function check(key, v, had, now) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Wrong('Something in it isn’t valid.');
  if (key[0] === 'g') return { name: text(v.name, 100, 'The name', true), note: text(v.note ?? '', 2000, 'The note'), members: list(v.members ?? []) };
  if (key === 'page') {
    const page = {};
    for (const f of FIELDS) if (v[f]) {
      const x = v[f], b = f === 'bday';
      if (!LEVELS.includes(x.to)) throw new Wrong('Choose who sees it.');
      if (b && x.v && !(Array.isArray(x.v) && x.v.length === 3 && x.v.every((n) => n === null || Number.isInteger(n)))) throw new Wrong('The birthday isn’t valid.');
      page[f] = { v: b ? x.v || null : text(x.v ?? '', f === 'about' ? 2000 : 300, 'That'), to: x.to, with: list(x.with ?? []), not: list(x.not ?? []) };
    }
    return page;
  }
  if (!REPEATS.includes(v.repeat) || !time(v.start)) throw new Wrong('Choose when it should ring.');
  if (v.who && !WHO.test(v.who)) throw new Wrong('Choose who it’s about.');
  const due = time(v.due), r = { text: text(v.text, 500, 'The reminder', true), who: v.who || '', start: time(v.start), repeat: v.repeat, them: !!v.them && !!v.who, later: time(v.later), due };
  // The last time it rang. One brought back by Undo still knows, so it doesn't ring or go out again.
  r.rung = had?.rung ?? time(v.rung);
  r.at = had && had.start === r.start && had.repeat === r.repeat ? had.at : next(r.start, r.repeat, Math.max(due || 0, r.rung || 0, now - SLACK));
  r.sent = had?.sent ?? v.sent ?? null;
  return r;
}

// `send(uuid, to, body, key)` writes one Contacts message. `ring(title, text)` shows a notice on this computer.
export function mine({ dir, send, ring, clock = Date.now }) {
  const open = {}, busy = new Set();
  const file = (uuid) => { if (!WHO.test(uuid)) throw new Error('bad account'); return path.join(dir, `mine-${uuid}.json`); };
  const get = (uuid) => (open[uuid] ||= fs.existsSync(file(uuid)) ? JSON.parse(fs.readFileSync(file(uuid), 'utf8')) : { rev: 0, items: {} });
  const save = (uuid) => { const f = file(uuid); open[uuid].rev++; fs.writeFileSync(`${f}.tmp`, JSON.stringify(open[uuid]), { mode: 0o600 }); fs.renameSync(`${f}.tmp`, f); };

  async function deliver(uuid, id, when) {
    const items = get(uuid).items, r = items[id], to = r.who.startsWith('g-') ? items[r.who]?.members ?? [] : [r.who], sent = { when, state: 'sending', ok: 0, failed: [] };
    r.sent = sent; save(uuid);
    // The key belongs to this person and this time, so nothing is ever sent twice, even after a crash.
    for (const k of to) try { await send(uuid, k, `Reminder: ${r.text}`, `reminder-${id}-${when}-${k}`); sent.ok++; } catch (e) { sent.failed.push({ k, why: e.message }); }
    sent.state = 'done'; save(uuid);
  }
  // Sends one that was missed because this computer was off. Only when asked to.
  async function late(uuid, id) {
    const r = get(uuid).items[id]; if (!r?.sent || r.sent.state !== 'missed' || busy.has(id)) return;
    busy.add(id); try { await deliver(uuid, id, r.sent.when); } finally { busy.delete(id); }
  }
  async function tick(accounts) {
    const now = clock();
    for (const uuid of accounts) for (const [id, r] of Object.entries(get(uuid).items)) {
      if (id[0] !== 'r' || busy.has(id)) continue;
      // Stopped halfway through sending: carry on if it is still about now, else say it was missed.
      if (r.sent?.state === 'sending') { busy.add(id); (now - r.sent.when > LATE ? Promise.resolve(void ((r.sent.state = 'missed'), save(uuid))) : deliver(uuid, id, r.sent.when)).finally(() => busy.delete(id)); continue; }
      const again = r.later && r.later <= now, first = r.at && r.at <= now;
      if (!again && !first) continue;
      const when = first ? r.at : r.later, old = now - when > LATE;
      r.due = when; r.later = null;
      if (first) { r.rung = when; r.at = next(r.start, r.repeat, now); }
      if (first && r.them) r.sent = { when, state: old ? 'missed' : 'sending', ok: 0, failed: [] };
      save(uuid); ring?.('Reminder', r.text);
      if (first && r.them && !old) { busy.add(id); deliver(uuid, id, when).finally(() => busy.delete(id)); }
    }
  }
  return {
    all: (uuid) => get(uuid), tick, late,
    put(uuid, key, value) {
      if (!KEY.test(key)) throw new Wrong('Something in it isn’t valid.');
      const s = get(uuid); if (!s.items[key] && Object.keys(s.items).length >= 2000) throw new Wrong('The limit of 2,000 items is reached.');
      s.items[key] = check(key, value, s.items[key], clock()); save(uuid); return s.items[key];
    },
    drop(uuid, key) { const s = get(uuid); if (s.items[key]) { delete s.items[key]; save(uuid); } },
    Wrong,
  };
}
