import { explore, compile, slice } from './engine.ts';
import type { Scn } from './engine.ts';
import { s1b } from './scenario-1.ts';
import { s1 } from './first-draft-scenario.ts';
const good = (e: string) => ['good', 'body'].includes(s1b.events[e]!);
const rep = (n: string, s: Scn, cap = 500000) => {
  const t = performance.now();
  const g = explore(s, cap);
  console.log(
    n.padEnd(34),
    g.tooBig ? `>${cap}` : g.n,
    Math.round(performance.now() - t) + 'ms',
    'dropped:',
    g.dropped.join(',') || '-',
  );
  return g;
};
const g = rep('scenario 1, new rules', s1b);
rep('scenario 1, old rules (once)', s1 as any);
console.log(
  'never ran',
  s1b.rules.map((r) => r.id).filter((r) => !g.ranS.has(r)),
  'unsettled',
  g.uns,
);
const all = g.dist(['good', 'partial', 'poor', 'safety'], () => true);
console.log('dead situations', [...all].filter((d: number) => d < 0).length);
const dg = g.dist(['good'], good);
console.log('fewest good moves to a good ending from start:', dg[0]);
const trace = (e: string) => {
  let i = g.st.findIndex((x: any) => x.e && g.c.E[x.e - 1] === e);
  const p: string[] = [];
  while (g.par[i] >= 0) {
    p.unshift(g.evs[g.pev[i]]);
    i = g.par[i];
  }
  return p;
};
for (const e of Object.keys(s1b.endings)) console.log(' shortest', e, trace(e));
console.log(
  'single-event exploit:',
  g.evs.filter((e: string) => {
    let x = g.c.init;
    for (let i = 0; i < 30 && !x.e; i++) x = g.c.step(x, e)!;
    return (x.e && s1b.endings[g.c.E[x.e - 1]] === 'good') || x.v[0] >= 8;
  }),
);
// bigger ones
const big = (n: number, f: number, used: boolean): Scn => {
  const x = structuredClone(s1b);
  for (let i = 0; i < n; i++) {
    x.vars['v' + i] = 5;
    x.rules.push(
      { id: `v${i}a`, on: 'offered_choice', do: [{ add: ['v' + i, 1, 8] }] },
      { id: `v${i}b`, on: 'rushed', do: [{ add: ['v' + i, -1] }] },
      { id: `v${i}c`, on: ['gave_time', 'explained_step', 'greeted'][i]!, do: [{ add: ['v' + i, 1] }] },
    );
    if (used)
      x.rules.push({
        id: `v${i}g`,
        on: 'gave_time',
        when: { min: { ['v' + i]: 9 } },
        do: [{ add: ['trust', 1, 9] }],
      });
  }
  for (let i = 0; i < f; i++) {
    x.facts.push('f' + i);
    x.rules.push({
      id: 'uf' + i,
      on: 'gave_time',
      when: { min: { trust: 3 + (i % 6) } },
      do: [{ unlock: 'f' + i }],
    });
    if (used)
      x.rules.push({
        id: 'gf' + i,
        on: 'explained_step',
        when: { has: ['f' + i] },
        do: [{ add: ['trust', 1, 7] }],
      });
  }
  return x;
};
rep('4 numbers, 8 facts, extras unguarded', big(2, 6, false));
rep('3 numbers, 5 facts, all guarded', big(1, 3, true));
rep('3 numbers, 8 facts, all guarded', big(1, 6, true));
rep('4 numbers, 5 facts, all guarded', big(2, 3, true), 1500000);
// path not taken: walk a clumsy attempt
const walk = [
  ['greeted'],
  ['rushed'],
  ['asked_permission'],
  ['asked_open_question'],
  ['commanded'],
  ['acknowledged_feeling'],
  ['asked_open_question'],
  ['offered_to_return_later'],
];
let x = g.c.init;
const gi = (y: any) => g.id.get(g.enc(y))!;
console.log('--- path not taken');
walk.forEach((evs, i) => {
  const b = x;
  let y = x;
  for (const e of evs) y = g.c.step(y, e)!;
  const best = g.evs
    .filter(good)
    .map((e: string) => [e, dg[gi(g.c.step(b, e)!)], g.c.step(b, e)!.v[0]])
    .filter((q: any) => q[1] >= 0)
    .sort((p: any, q: any) => p[1] - q[1] || q[2] - p[2])[0];
  console.log(
    i + 1,
    evs.join('+').padEnd(26),
    'trust',
    b.v[0],
    '->',
    y.v[0],
    '| distance',
    dg[gi(b)],
    '->',
    dg[gi(y)],
    '| best',
    best,
    y.e ? 'ENDED ' + g.c.E[y.e - 1] + ' (' + s1b.endings[g.c.E[y.e - 1]] + ')' : '',
  );
  x = y;
});
// swarm
const P: Record<string, Record<string, number>> = {
  skilled: {
    greeted: 2,
    introduced_self: 2,
    asked_permission: 4,
    acknowledged_feeling: 5,
    asked_open_question: 5,
    came_to_level: 2,
    explained_step: 2,
    invited_participation: 3,
    offered_to_return_later: 1,
    rushed: 0.3,
  },
  rushed: {
    greeted: 1,
    rushed: 5,
    commanded: 3,
    explained_step: 1,
    asked_permission: 1,
    ignored_refusal: 2,
    offered_to_return_later: 0.5,
    quiet: 1,
  },
  rude: { commanded: 4, patronised: 3, threatened: 1, argued_facts: 3, used_force: 0.4, quiet: 1 },
  careful_beginner: {
    greeted: 2,
    introduced_self: 2,
    asked_permission: 4,
    offered_choice: 3,
    explained_step: 3,
    quiet: 3,
    acknowledged_feeling: 1,
    asked_open_question: 1,
    offered_to_return_later: 1,
  },
};
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const t = performance.now();
for (const [p, w] of Object.entries(P)) {
  const tot = Object.values(w).reduce((a, b) => a + b);
  const r: Record<string, number> = {};
  let len = 0;
  for (let n = 0; n < 500; n++) {
    let y = g.c.init,
      k = 0;
    for (; k < 30 && !y.e; k++) {
      let q = rnd() * tot,
        e = '';
      for (e in w) if ((q -= w[e]!) < 0) break;
      y = g.c.step(y, e)!;
    }
    const E = y.e ? g.c.E[y.e - 1] : '30 turns';
    r[E] = (r[E] ?? 0) + 1;
    len += k;
  }
  console.log(p.padEnd(17), r, 'avg turns', (len / 500).toFixed(1));
}
console.log('swarm of 2000:', Math.round(performance.now() - t) + 'ms');
