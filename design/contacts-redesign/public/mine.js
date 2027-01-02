// The rules behind groups, your page and reminders. Nothing here draws or saves: app.js draws, data.js saves.
const Mine = {};
{
  const known = (k) => { const p = S.people[k]; return p && p.name !== null ? p : null; };

  /* ---------- Groups ---------- */
  // Someone removed from your contacts, here or in another app, no longer counts as in a group.
  Mine.members = (id) => (S.mine[id]?.members || []).filter(known);
  Mine.groups = () => Object.keys(S.mine).filter((k) => k[0] === 'g').map((k) => ({ k, group: true, ...S.mine[k], members: Mine.members(k) })).sort((a, b) => a.name.localeCompare(b.name));
  Mine.group = (id) => (S.mine[id] && id[0] === 'g' ? { k: id, group: true, ...S.mine[id], members: Mine.members(id) } : null);
  Mine.groupsOf = (k) => Mine.groups().filter((g) => g.members.includes(k));
  // People and groups as people: each once, and no one you blocked.
  Mine.everyone = (keys) => [...new Set(keys.flatMap((k) => (k.startsWith('g-') ? Mine.members(k) : [k])))].filter((k) => S.people[k] && S.people[k].reach !== 'block');
  Mine.id = (kind) => `${kind}-${crypto.randomUUID()}`;

  /* ---------- Your page: who sees what ---------- */
  // [field, name, what an empty one says, who sees it until you choose, long text, an example]
  Mine.FIELDS = [
    ['headline', 'Role', 'Add a role', 'saved', false, 'Product designer'],
    ['about', 'Bio', 'Add a short bio', 'saved', true, 'Work, interests, what a good day looks like'],
    ['ask', 'Ask about', 'Add topics', 'saved', false, 'Layouts, onboarding, naming'],
    ['best', 'Best reached by', 'Add a preference', 'saved', false, 'DM first, Ring after 11:00'],
    ['email', 'Email', 'Add email', 'trusted', false, 'name@example.com'],
    ['phone', 'Phone', 'Add phone', 'trusted', false, '+44 20 7946 0123'],
    ['bday', 'Birthday', 'Add birthday', 'trusted'],
    ['place', 'Location', 'Add a city', 'trusted', false, 'Ahmedabad'],
    ['link', 'Website', 'Add a website', 'all', false, 'example.com'],
    ['silicons', 'Silicons', '', 'me'],
  ];
  Mine.LEVELS = { all: ['Everyone', 'On Team of Silicons'], saved: ['Contacts', 'Everyone saved here'], trusted: ['Trusted', 'Contacts you trust'], me: ['Private', 'Only you'] };
  Mine.item = (f) => S.mine.page?.[f] || { v: f === 'bday' ? null : '', to: Mine.FIELDS.find((x) => x[0] === f)[3], with: [], not: [] };
  Mine.setItem = (f, change) => { S.mine.page = { ...S.mine.page, [f]: { ...Mine.item(f), ...change } }; };
  Mine.silicons = () => Object.keys(S.people).filter((k) => { const p = known(k); return p?.si && p.by?.uuid === S.me.uuid; });
  // What there is to see. Your Silicons fill themselves in.
  Mine.filled = () => Mine.FIELDS.filter(([f]) => (f === 'silicons' ? Mine.silicons().length : Mine.item(f).v)).map(([f]) => f);
  // The closest choice wins: a person by name, then their groups, then how much you trust them. A no beats a yes.
  Mine.sees = (x, k) => {
    const p = S.people[k]; if (!p) return x.to === 'all';
    if (p.reach === 'block' || x.not.includes(k)) return false;
    if (p.name !== null) {
      if (x.with.includes(k)) return true;
      const inside = (w) => w.startsWith('g-') && Mine.members(w).includes(k);
      if (x.not.some(inside)) return false;
      if (x.with.some(inside)) return true;
      if (x.to === 'saved' || (x.to === 'trusted' && p.trust > 1)) return true;
    } else if (x.not.some((w) => w === k)) return false;
    return x.to === 'all';
  };
  // For a person: 0 or 1. For a group: how many of its members.
  Mine.seen = (x, k) => (k.startsWith('g-') ? Mine.members(k) : [k]).filter((m) => Mine.sees(x, m)).length;
  Mine.audience = (x) => Object.keys(S.people).filter((k) => known(k) && Mine.sees(x, k));
  // Shows or hides one thing for one person or group, by changing as little as possible.
  Mine.show = (f, k, on) => {
    const x = Mine.item(f), next = { ...x, with: x.with.filter((w) => w !== k), not: x.not.filter((w) => w !== k) }, size = k.startsWith('g-') ? Mine.members(k).length : 1, n = Mine.seen(next, k);
    if (on && n < size) next.with.push(k);
    if (!on && n) next.not.push(k);
    Mine.setItem(f, next);
  };
  Mine.nameOf = (k) => (k.startsWith('g-') ? S.mine[k]?.name : known(k)?.name) || '';
  Mine.level = (x) => {
    const names = (l) => { const n = l.map(Mine.nameOf).filter(Boolean); return n.length > 2 ? `${n.length} more` : n.join(' and '); }, w = names(x.with), n = names(x.not);
    return (x.to === 'me' && w ? w.replace(/^(\d+) more$/, '$1 you chose') : Mine.LEVELS[x.to][0] + (w ? ` and ${w}` : '')) + (n ? `, not ${n.replace(' and ', ' or ').replace(/^(\d+) more$/, '$1 people')}` : '');
  };
  Mine.words = (f, v) => (f === 'bday' && v ? new Date(v[2] || 2000, v[0] - 1, v[1]).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(v[2] ? { year: 'numeric' } : {}) }) : v);
  // Your page as one person sees it, or as a message to them.
  Mine.for = (k) => Object.fromEntries(Mine.filled().filter((f) => Mine.sees(Mine.item(f), k)).map((f) => [f, f === 'silicons' ? Mine.silicons() : Mine.item(f).v]));
  Mine.letter = (k) => { const page = Mine.for(k); return Object.entries(page).map(([f, v]) => (f === 'headline' ? v : f === 'about' ? v : f === 'silicons' ? `My Silicons: ${v.map((s) => `${S.people[s].real} (${S.people[s].id})`).join(', ')}` : `${Mine.FIELDS.find((x) => x[0] === f)[1]}: ${Mine.words(f, v)}`)).join('\n'); };

  // Taking someone out of your contacts also takes them out of your groups and off your page's lists.
  Mine.forget = (k) => {
    for (const [id, x] of Object.entries(S.mine)) {
      if (id[0] === 'g' && x.members.includes(k)) S.mine[id] = { ...x, members: x.members.filter((m) => m !== k) };
      if (id[0] === 'r' && x.who === k) delete S.mine[id];
      if (id[0] === 'g' && k === id) delete S.mine[id];
    }
    for (const [f, x] of Object.entries(S.mine.page || {})) if (x.with.includes(k) || x.not.includes(k)) Mine.setItem(f, { with: x.with.filter((w) => w !== k), not: k.startsWith('g-') ? x.not.filter((w) => w !== k) : x.not });
  };

  /* ---------- Reminders ---------- */
  Mine.REPEATS = { none: 'Once', day: 'Every day', weekday: 'Every weekday', week: 'Every week', '2weeks': 'Every 2 weeks', month: 'Every month', year: 'Every year' };
  Mine.reminders = () => Object.keys(S.mine).filter((k) => k[0] === 'r').map((k) => { const r = S.mine[k]; return { k, ...r, next: Math.min(r.later || Infinity, r.at === undefined ? r.start : r.at || Infinity) }; });
  Mine.due = () => Mine.reminders().filter((r) => r.due).sort((a, b) => a.due - b.due);
  Mine.coming = () => Mine.reminders().filter((r) => !r.due && r.next < Infinity).sort((a, b) => a.next - b.next);
  Mine.about = (k) => Mine.reminders().filter((r) => r.who === k).sort((a, b) => (a.due || a.next) - (b.due || b.next));
}
