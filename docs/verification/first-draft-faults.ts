import { step, init, explore, key } from './first-draft-engine.ts';
import { s1 } from './first-draft-scenario.ts';
import type { Scn } from './first-draft-engine.ts';
console.log('--- repeat ONE event 8 times');
for (const e of Object.keys(s1.events)) {
  let s = init(s1);
  let n = 0;
  for (; n < 8 && !s.ending; n++) s = step(s1, s, e).s;
  if (s.vars.trust! >= 8 || (s.ending && s1.endings[s.ending] === 'good'))
    console.log(e, 'x' + n, JSON.stringify(s.vars), s.ending, s.stage);
}
console.log('--- spec bug: auto rule whose condition stays true');
const b: Scn = {
  ...s1,
  rules: [
    ...s1.rules,
    { id: 'zz', on: 'auto', when: { min: { trust: 6 } }, do: [{ unlock: 'fear_of_falling' }] },
  ],
};
{
  let s = init(b);
  s = { ...s, vars: { trust: 7, distress: 2 } };
  let rounds = 0;
  const naive = () => {
    let c = true;
    while (c && rounds < 9) {
      c = b.rules.some((r) => r.on === 'auto' && r.when?.min?.trust === 6 && !r.when.stage);
      rounds++;
    }
  };
  naive();
  console.log('literal "until none applies" rounds:', rounds, '(limit 8 => false CHK-05)');
  console.log('with "until nothing changes" settles:', !step(b, s, 'greeted').unsettled);
}
console.log('--- order independence inside one turn (kind + rough lines)');
const run = (ev: string[]) => {
  let s = init(s1);
  for (const e of ev) s = step(s1, s, e).s;
  return s;
};
console.log(
  'ack,rushed',
  run(['acknowledged_feeling', 'rushed']).vars,
  'rushed,ack',
  run(['rushed', 'acknowledged_feeling']).vars,
);
console.log(
  'at trust 9: ',
  (() => {
    const f = (e: string[]) => {
      let s = { ...init(s1), vars: { trust: 9, distress: 3 } };
      for (const x of e) s = step(s1, s, x).s;
      return s.vars.trust;
    };
    return [f(['acknowledged_feeling', 'rushed']), f(['rushed', 'acknowledged_feeling'])];
  })(),
);
console.log('--- size growth');
const more = (n: number, facts: number): Scn => {
  const x = structuredClone(s1);
  for (let i = 0; i < n; i++) {
    x.vars['v' + i] = 5;
    for (const e of ['asked_permission', 'offered_choice', 'rushed', 'commanded'])
      x.rules.push({
        id: `v${i}${e}`,
        on: e,
        do: [{ add: ['v' + i, e === 'rushed' || e === 'commanded' ? -1 : 1] }],
      });
    x.rules.push({ id: `w${i}`, on: Object.keys(x.events)[i + 7]!, do: [{ add: ['v' + i, 1] }] });
  }
  for (let i = 0; i < facts; i++) {
    x.facts.push('f' + i);
    x.rules.push({
      id: 'uf' + i,
      on: 'gave_time',
      when: { min: { trust: 3 + i } },
      do: [{ unlock: 'f' + i }],
    });
  }
  return x;
};
for (const [n, f] of [
  [0, 3],
  [1, 0],
  [1, 3],
  [2, 3],
] as const) {
  const t = performance.now();
  const g = explore(more(n, f), 400000);
  console.log(
    `vars ${2 + n} facts ${2 + f}:`,
    g.tooBig ? '>400k' : g.seen.size,
    Math.round(performance.now() - t) + 'ms',
    Math.round(process.memoryUsage().heapUsed / 1e6) + 'MB',
  );
}
