// Faithful implementation of SDD section 7.3 (as written) + 8 checker + 12.4 path + swarm
export type Cond = {
  stage?: string;
  notStage?: string;
  min?: Record<string, number>;
  max?: Record<string, number>;
  has?: string[];
  lacks?: string[];
  flag?: string;
  noFlag?: string;
};
export type Eff = {
  add?: [string, number];
  set?: [string, number];
  unlock?: string;
  goto?: string;
  flag?: string;
  end?: string;
};
export type Rule = { id: string; on: string; when?: Cond; do: Eff[]; priority?: number; once?: boolean };
export type Scn = {
  stages: string[];
  start: string;
  vars: Record<string, number>;
  facts: string[];
  events: Record<string, 'good' | 'poor' | 'unsafe' | 'body' | 'system'>;
  rules: Rule[];
  endings: Record<string, 'good' | 'partial' | 'poor' | 'safety'>;
};
export type St = {
  stage: string;
  vars: Record<string, number>;
  facts: string[];
  fired: string[];
  flags: string[];
  ending: string | null;
};
export const init = (s: Scn): St => ({
  stage: s.start,
  vars: { ...s.vars },
  facts: [],
  fired: [],
  flags: [],
  ending: null,
});
const ok = (c: Cond | undefined, s: St) =>
  !c ||
  ((!c.stage || c.stage === s.stage) &&
    (!c.notStage || c.notStage !== s.stage) &&
    Object.entries(c.min ?? {}).every(([k, v]) => s.vars[k]! >= v) &&
    Object.entries(c.max ?? {}).every(([k, v]) => s.vars[k]! <= v) &&
    (c.has ?? []).every((f) => s.facts.includes(f)) &&
    (c.lacks ?? []).every((f) => !s.facts.includes(f)) &&
    (!c.flag || s.flags.includes(c.flag)) &&
    (!c.noFlag || !s.flags.includes(c.noFlag)));
const uniq = (a: string[]) => [...new Set(a)].sort();
function apply(scn: Scn, s: St, rs: Rule[]): St {
  if (!rs.length) return s;
  const add: Record<string, number> = {};
  const n: St = { ...s, vars: { ...s.vars }, facts: [...s.facts], fired: [...s.fired], flags: [...s.flags] };
  for (const r of rs) for (const e of r.do) if (e.add) add[e.add[0]] = (add[e.add[0]] ?? 0) + e.add[1];
  for (const k in add) n.vars[k] = Math.max(0, Math.min(10, n.vars[k]! + add[k]!));
  for (const r of rs) {
    for (const e of r.do) {
      if (e.set) n.vars[e.set[0]] = Math.max(0, Math.min(10, e.set[1]));
      if (e.unlock) n.facts.push(e.unlock);
      if (e.flag) n.flags.push(e.flag);
      if (e.goto) n.stage = e.goto;
      if (e.end && !n.ending) n.ending = e.end;
    }
    if (r.once) n.fired.push(r.id);
  }
  n.facts = uniq(n.facts);
  n.flags = uniq(n.flags);
  n.fired = uniq(n.fired);
  return n;
}
const match = (scn: Scn, s: St, ev: string) =>
  scn.rules
    .filter((r) => r.on === ev && !(r.once && s.fired.includes(r.id)) && ok(r.when, s))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || (a.id < b.id ? -1 : 1));
export function step(scn: Scn, s0: St, ev: string): { s: St; ran: string[]; unsettled: boolean } {
  if (s0.ending) return { s: s0, ran: [], unsettled: false };
  let rs = match(scn, s0, ev);
  let s = apply(scn, s0, rs);
  const ran = rs.map((r) => r.id);
  let i = 0;
  while (!s.ending) {
    const a = match(scn, s, 'auto');
    if (!a.length) break;
    const n = apply(scn, s, a);
    ran.push(...a.map((r) => r.id));
    if (key(n) === key(s)) break;
    s = n;
    if (++i >= 8) return { s, ran, unsettled: true };
  }
  return { s, ran, unsettled: false };
}
export const key = (s: St) => JSON.stringify([s.stage, s.vars, s.facts, s.fired, s.flags, s.ending]);
export function explore(scn: Scn, cap = 250000) {
  const evs = Object.keys(scn.events);
  const seen = new Map<string, { s: St; from: string | null; ev: string | null }>();
  const rev = new Map<string, string[]>();
  const q: string[] = [];
  const s0 = init(scn),
    k0 = key(s0);
  seen.set(k0, { s: s0, from: null, ev: null });
  q.push(k0);
  const ran = new Set<string>();
  let unsettled = false;
  for (let h = 0; h < q.length; h++) {
    if (seen.size > cap) return { tooBig: true, seen, rev, ran, unsettled };
    const k = q[h]!;
    const { s } = seen.get(k)!;
    if (s.ending) continue;
    for (const e of evs) {
      const r = step(scn, s, e);
      unsettled ||= r.unsettled;
      r.ran.forEach((x) => ran.add(x));
      const nk = key(r.s);
      if (!rev.has(nk)) rev.set(nk, []);
      rev.get(nk)!.push(k);
      if (!seen.has(nk)) {
        seen.set(nk, { s: r.s, from: k, ev: e });
        q.push(nk);
      }
    }
  }
  return { tooBig: false, seen, rev, ran, unsettled };
}
