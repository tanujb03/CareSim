import { explore } from './engine.ts';
import { s1b } from './scenario-1.ts';
const g = explore(s1b);
const main = g.dist(['good'], () => false); // placeholder
// distance to the MAIN ending only
const s2 = structuredClone(s1b);
for (const k in s2.endings) if (k !== 'agreed' && s2.endings[k] === 'good') s2.endings[k] = 'good2';
const m = explore(s2);
const dm = m.dist(['good'], (e: string) => ['good', 'body'].includes(s1b.events[e]!));
const at = (x: any) => dm[m.id.get(m.enc(x))!]!;
const pair: Record<string, string[]> = {
  rushed: ['gave_time', 'explained_step'],
  commanded: ['asked_permission', 'offered_choice'],
  argued_facts: ['acknowledged_feeling'],
  patronised: ['used_respectful_address'],
  ignored_refusal: ['acknowledged_feeling', 'gave_space'],
  threatened: ['acknowledged_feeling'],
  used_force: ['gave_space'],
  quiet: ['asked_open_question'],
  offered_to_return_later: ['acknowledged_feeling'],
};
const run = (name: string, walk: string[]) => {
  let x = m.c.init;
  const rows: any[] = [];
  walk.forEach((e, i) => {
    if (x.e) return;
    const y = m.c.step(x, e)!;
    for (const alt of pair[e] ?? []) {
      if (e === 'offered_to_return_later' && y.e && s1b.endings[m.c.E[y.e - 1]!] === 'good') continue;
      const z = m.c.step(x, alt)!;
      const D = (q: any) => (q.e && at(q) < 0 ? 99 : at(q));
      rows.push({
        turn: i + 1,
        did: e,
        trust: x.v[0],
        got: y.v[0],
        instead: alt,
        would: z.v[0],
        regret: D(y) - D(z),
        dt: z.v[0]! - y.v[0]!,
      });
    }
    x = y;
  });
  const pick: any[] = [];
  for (const r of rows.sort((a, b) => b.regret - a.regret || b.dt - a.dt)) {
    if (r.regret <= 0 && r.dt <= 0) continue;
    if (pick.some((p) => p.turn === r.turn || p.instead === r.instead)) continue;
    pick.push(r);
    if (pick.length === 2) break;
  }
  console.log(name);
  pick.sort((a, b) => a.turn - b.turn).forEach((r) => console.log('  ', r));
  if (!pick.length) console.log('   nothing better to suggest');
};
run('clumsy', [
  'greeted',
  'rushed',
  'asked_permission',
  'asked_open_question',
  'commanded',
  'acknowledged_feeling',
  'asked_open_question',
  'offered_to_return_later',
]);
run('arguer', ['introduced_self', 'argued_facts', 'argued_facts', 'patronised', 'ignored_refusal']);
run('good', [
  'greeted',
  'acknowledged_feeling',
  'asked_open_question',
  'acknowledged_feeling',
  'invited_participation',
]);
// soundness: every random walk stays inside the explored map
let miss = 0,
  steps = 0;
for (let n = 0; n < 20000; n++) {
  let x = g.c.init;
  for (let k = 0; k < 30 && !x.e; k++) {
    x = g.c.step(x, g.evs[Math.floor(Math.random() * g.evs.length)])!;
    steps++;
    if (!g.id.has(g.enc(x))) miss++;
    if (x.v.some((q: number) => q < 0 || q > 10)) miss++;
  }
}
console.log('soundness: steps', steps, 'outside the map', miss);
// quote check across scripts
const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, ' ')
    .trim();
const naive = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
const T: [string, string, boolean][] = [
  ['Aap kaise hain? Main Asha hoon.', 'main asha hoon', true],
  ['बड़े पापा, क्या मैं अंदर आ सकती हूँ?', 'क्या मैं अंदर आ सकती हूँ', true],
  ['बड़े पापा जी', 'बड़े पापा जी', true],
  ['क्\u200dया मैं बैठूँ', 'क्या मैं बैठूँ', true],
  ['तुम्ही कसे आहात', 'तुम्ही  कसे आहात!', true],
  ['Chalo jaldi karo', 'please may I', false],
  ['हाँ', '', false],
  ['रुको', 'रु', false],
];
const has = (t: string, q: string) => {
  const a = ` ${norm(t)} `,
    b = norm(q);
  return b.length > 0 && a.includes(` ${b} `);
};
for (const [t, q, w] of T)
  console.log(
    has(t, q) === w ? 'ok  ' : 'FAIL',
    JSON.stringify(q),
    '| latin-only version would say',
    naive(t).includes(naive(q)),
  );
