// The clockwork of reminders, without a page: node test/mine.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { mine, next } from '../mine.mjs';
const T = (...a) => new Date(...a).getTime(), day = (t) => new Date(t).toDateString().slice(4, 10);
assert.equal(next(T(2027, 0, 5, 9), 'none', T(2027, 0, 5, 9)), null);
assert.equal(next(T(2027, 0, 5, 9), 'week', T(2027, 0, 5, 9)), T(2027, 0, 12, 9));
assert.equal(next(T(2027, 0, 1, 9), 'weekday', T(2027, 0, 1, 9)), T(2027, 0, 4, 9));          // Friday, then Monday
assert.deepEqual([T(2027, 0, 31, 9), T(2027, 1, 28, 9), T(2027, 2, 31, 9)].map((t) => day(next(T(2027, 0, 31, 9), 'month', t))), ['Feb 28', 'Mar 31', 'Apr 30']);
assert.equal(next(T(2024, 1, 29, 9), 'year', T(2027, 0, 1)), T(2027, 1, 28, 9)); assert.equal(next(T(2024, 1, 29, 9), 'year', T(2027, 5, 1)), T(2028, 1, 29, 9));
for (const r of ['day', 'weekday', 'week', '2weeks', 'month', 'year']) { let t = T(2001, 0, 31, 8, 30); for (const a of [T(2019, 4, 4), T(2026, 11, 31, 8, 30), T(2026, 11, 31, 8, 31)]) { const n = next(t, r, a); assert.ok(n > a, r); assert.equal(new Date(n).getHours(), 8); assert.ok(n - a <= { day: 2, weekday: 4, week: 8, '2weeks': 15, month: 32, year: 367 }[r] * 864e5, r); } }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mine-')), sent = [], rung = []; let now = T(2027, 0, 4, 8), refuse = '';
const make = () => mine({ dir, clock: () => now, ring: (_, t) => rung.push(t), send: async (u, to, body, key) => { if (to === refuse) throw new Error('Blocked'); sent.push([to, body, key]); } });
let m = make(); const U = 'me-1', wait = () => new Promise((r) => setTimeout(r, 20));
m.put(U, 'g-design', { name: ' Design ', members: ['ana', 'bo', 'ana'] }); assert.deepEqual(m.all(U).items['g-design'], { name: 'Design', note: '', members: ['ana', 'bo'] });
m.put(U, 'r-review', { text: 'Review', who: 'g-design', start: T(2027, 0, 4, 9), repeat: 'week', them: true }); m.put(U, 'r-callana', { text: 'Call Ana', who: 'ana', start: T(2027, 0, 4, 9), repeat: 'none', them: false });
await m.tick([U]); assert.equal(rung.length, 0);
now = T(2027, 0, 4, 9); refuse = 'bo'; await m.tick([U]); await m.tick([U]); await wait();
let r = m.all(U).items['r-review']; assert.equal(rung.length, 2); assert.deepEqual(sent.map((x) => x.slice(0, 2)), [['ana', 'Reminder: Review']]); assert.equal(r.due, now); assert.equal(r.at, T(2027, 0, 11, 9)); assert.deepEqual(r.sent.failed, [{ k: 'bo', why: 'Blocked' }]);
assert.equal(m.all(U).items['r-callana'].at, null); assert.equal(m.all(U).items['r-callana'].due, now);
m.put(U, 'r-review', { ...r, due: null }); assert.equal(m.all(U).items['r-review'].at, T(2027, 0, 11, 9)); await m.tick([U]); assert.equal(rung.length, 2, 'done stays done');
m.put(U, 'r-callana', { ...m.all(U).items['r-callana'], due: null, later: now + 36e5 }); now += 36e5; await m.tick([U]); assert.equal(rung.length, 3, 'snoozed rings again'); assert.equal(sent.length, 1, 'and is not sent again');
// Off for ten days: it is not sent late by itself, but can be when asked.
m = make(); now = T(2027, 0, 14, 12); refuse = ''; await m.tick([U]); await wait(); r = m.all(U).items['r-review']; assert.equal(sent.length, 1); assert.equal(r.sent.state, 'missed'); assert.equal(r.at, T(2027, 0, 18, 9)); await m.late(U, 'r-review'); assert.equal(sent.length, 3); assert.equal(m.all(U).items['r-review'].sent.state, 'done'); await m.late(U, 'r-review'); assert.equal(sent.length, 3);
// Stopped halfway through sending: the same keys go again, so Contacts keeps one of each.
now = T(2027, 0, 18, 9); await m.tick([U]); await wait(); const keys = sent.slice(-2).map((x) => x[2]); m.all(U).items['r-review'].sent.state = 'sending'; m.put(U, 'g-other1', { name: 'x' }); m = make(); now += 60_000; await m.tick([U]); await wait(); assert.deepEqual(sent.slice(-2).map((x) => x[2]), keys);
// Deleted and brought back a moment after ringing: it waits for next week and nothing goes out again.
r = { ...m.all(U).items['r-review'], due: null }; let count = [sent.length, rung.length]; m.drop(U, 'r-review'); m.put(U, 'r-review', r); assert.equal(m.all(U).items['r-review'].at, T(2027, 0, 25, 9)); await m.tick([U]); await wait(); assert.deepEqual([sent.length, rung.length], count);
for (const [k, v] of [['x', {}], ['g-abcdef', { name: '' }], ['g-abcdef', { name: 'a', members: ['../x'] }], ['r-abcdef', { text: 'a', start: 5, repeat: 'hourly' }], ['page', { email: { v: 'a', to: 'world' } }], ['page', null]]) assert.throws(() => m.put(U, k, v), m.Wrong);
assert.deepEqual(m.put(U, 'page', { email: { v: 'a@b.c', to: 'trusted' }, evil: { v: 1 } }), { email: { v: 'a@b.c', to: 'trusted', with: [], not: [] } });
fs.rmSync(dir, { recursive: true }); console.log('reminders and store: all passed');
