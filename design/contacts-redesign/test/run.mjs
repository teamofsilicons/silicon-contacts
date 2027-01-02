// The whole app on http://127.0.0.1:4122 against the stand-in, with its own throwaway sessions.
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
await import('./standin.mjs');
const S = 'http://127.0.0.1:4123';
Object.assign(process.env, { PORT: '4122', INTERFACE_ID: 'test-contacts', ACCOUNTS_URL: S, ACCOUNTS_BACKEND_URL: S, CONTACTS_BACKEND_URL: S, EXAMPLE: '1', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-test-')) });
// Only the test copy answers /peek (the stand-in's insides) and /flows.js.
const http = (await import('node:http')).default, make = http.createServer;
http.createServer = (h) => make(async (req, res) => {
  if (req.url.startsWith('/peek')) { const r = await fetch(S + '/test' + req.url.slice(5)); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(await r.text()); }
  if (/^\/flows2?\.js$/.test(req.url)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(fs.readFileSync(path.join(import.meta.dirname, req.url.slice(1)))); }
  return h(req, res);
});
if (process.argv.includes('--people')) {
  // A little of everything, so each page has something to show.
  const n = (i) => `${String(i).padStart(8, '0')}-2222-4222-8222-222222222222`, h = (d, at) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, at).getTime(); }, r = (o) => ({ repeat: 'none', them: false, later: null, due: null, sent: null, at: o.start, ...o });
  const f = (v, to, w = [], not = []) => ({ v, to, with: w, not });
  fs.writeFileSync(path.join(process.env.DATA_DIR, 'mine-11111111-1111-4111-8111-111111111111.json'), JSON.stringify({ rev: 1, items: {
    'g-lisbon-project': { name: 'Lisbon project', note: 'Interviews, then the spring launch', members: [n(2), n(9), n(1), n(11)] }, 'g-family-people': { name: 'Family', note: '', members: [n(10)] }, 'g-my-silicons': { name: 'My Silicons', note: '', members: [n(1), n(11)] },
    page: { headline: f('Designs the parts people touch', 'all'), about: f('I work on how Carbons and Silicons meet each other. Always up for a walk and a messy whiteboard.', 'saved'), ask: f('Layouts, onboarding, naming things', 'saved'), best: f('DM first. Ring only after 11.', 'saved'), email: f('nila@example.com', 'trusted'), phone: f('+44 20 7946 0111', 'me', ['g-family-people', n(2)]), bday: f([3, 12, null], 'trusted'), place: f('Ahmedabad', 'saved', [], [n(3)]), silicons: f('', 'saved') },
    'r-lisbon-review': r({ text: 'Bring the sketches to the review', who: 'g-lisbon-project', start: h(1, 16), them: true }), 'r-catch-up-rui': r({ text: 'Catch up with Rui', who: n(9), start: h(12, 10), repeat: '2weeks' }), 'r-thank-maya': r({ text: 'Thank Maya for the icons', who: n(7), start: Date.now() - 1_200_000, at: null, due: Date.now() - 1_200_000 }),
  } }));
}
await import('../server.mjs');
