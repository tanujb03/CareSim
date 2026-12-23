// Engine v2: upTo/downTo caps, loop-until-stable, per-event cycle; checker v2: slicing + packed states
export type Cond = {
  stage?: string;
  min?: Record<string, number>;
  max?: Record<string, number>;
  has?: string[];
  lacks?: string[];
  flag?: string;
  noFlag?: string;
};
export type Eff = {
  add?: [string, number, number?];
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
  events: Record<string, string>;
  rules: Rule[];
  endings: Record<string, string>;
};
export type St = { g: number; v: number[]; f: number; o: number; fl: number; e: number }; // stage, vars, facts bits, once bits, flags bits, ending(0 none)
export function compile(s: Scn) {
  const V = Object.keys(s.vars),
    F = s.facts,
    E = Object.keys(s.endings),
    G = s.stages;
  const fl = [
    ...new Set(
      s.rules.flatMap((r) => [...r.do.map((d) => d.flag), r.when?.flag, r.when?.noFlag]).filter(Boolean),
    ),
  ] as string[];
  const on = s.rules.filter((r) => r.once).map((r) => r.id);
  const R = s.rules
    .map((r) => ({ ...r, oi: on.indexOf(r.id) }))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || (a.id < b.id ? -1 : 1));
  const by = new Map<string, typeof R>();
  for (const r of R) {
    if (!by.has(r.on)) by.set(r.on, []);
    by.get(r.on)!.push(r);
  }
  const ok = (c: Cond | undefined, x: St) => {
    if (!c) return true;
    if (c.stage && G.indexOf(c.stage) !== x.g) return false;
    for (const k in c.min) if (x.v[V.indexOf(k)]! < c.min[k]!) return false;
    for (const k in c.max) if (x.v[V.indexOf(k)]! > c.max[k]!) return false;
    for (const f of c.has ?? []) if (!((x.f >> F.indexOf(f)) & 1)) return false;
    for (const f of c.lacks ?? []) if ((x.f >> F.indexOf(f)) & 1) return false;
    if (c.flag && !((x.fl >> fl.indexOf(c.flag)) & 1)) return false;
    if (c.noFlag && (x.fl >> fl.indexOf(c.noFlag)) & 1) return false;
    return true;
  };
  const app = (x: St, rs: typeof R): St => {
    const n: St = { ...x, v: [...x.v] };
    const a = new Array(V.length).fill(0);
    for (const r of rs)
      for (const d of r.do)
        if (d.add) {
          const i = V.indexOf(d.add[0]);
          let q = d.add[1];
          const lim = d.add[2];
          if (lim !== undefined)
            q = q > 0 ? Math.min(q, Math.max(0, lim - x.v[i]!)) : Math.max(q, Math.min(0, lim - x.v[i]!));
          a[i] += q;
        }
    for (let i = 0; i < a.length; i++) n.v[i] = Math.max(0, Math.min(10, n.v[i]! + a[i]));
    for (const r of rs) {
      for (const d of r.do) {
        if (d.set) n.v[V.indexOf(d.set[0])] = d.set[1];
        if (d.unlock) n.f |= 1 << F.indexOf(d.unlock);
        if (d.flag) n.fl |= 1 << fl.indexOf(d.flag);
        if (d.goto) n.g = G.indexOf(d.goto);
        if (d.end && !n.e) n.e = E.indexOf(d.end) + 1;
      }
      if (r.oi >= 0) n.o |= 1 << r.oi;
    }
    return n;
  };
  const same = (a: St, b: St) =>
    a.g === b.g &&
    a.f === b.f &&
    a.o === b.o &&
    a.fl === b.fl &&
    a.e === b.e &&
    a.v.every((q, i) => q === b.v[i]);
  const pick = (x: St, ev: string) =>
    (by.get(ev) ?? []).filter((r) => !(r.oi >= 0 && (x.o >> r.oi) & 1) && ok(r.when, x));
  const step = (x: St, ev: string, ran?: string[]): St | null => {
    if (x.e) return x;
    let rs = pick(x, ev);
    let n = rs.length ? app(x, rs) : x;
    ran?.push(...rs.map((r) => r.id));
    for (let i = 0; i < 8; i++) {
      if (n.e) return n;
      rs = pick(n, 'auto');
      if (!rs.length) return n;
      const m = app(n, rs);
      if (same(m, n)) return n;
      ran?.push(...rs.map((r) => r.id));
      n = m;
    }
    return null;
  };
  const init: St = { g: G.indexOf(s.start), v: V.map((k) => s.vars[k]!), f: 0, o: 0, fl: 0, e: 0 };
  return { V, F, E, G, fl, on, step, init, s };
}
export function slice(s: Scn): { s: Scn; dropped: string[] } {
  const uv = new Set<string>(),
    uf = new Set<string>();
  for (const r of s.rules) {
    for (const k of [...Object.keys(r.when?.min ?? {}), ...Object.keys(r.when?.max ?? {})]) uv.add(k);
    for (const k of [...(r.when?.has ?? []), ...(r.when?.lacks ?? [])]) uf.add(k);
  }
  const vars = Object.fromEntries(Object.entries(s.vars).filter(([k]) => uv.has(k)));
  const facts = s.facts.filter((f) => uf.has(f));
  const rules = s.rules.map((r) => ({
    ...r,
    do: r.do.filter(
      (d) =>
        !(d.add && !uv.has(d.add[0])) && !(d.set && !uv.has(d.set[0])) && !(d.unlock && !uf.has(d.unlock)),
    ),
  }));
  return {
    s: { ...s, vars, facts, rules },
    dropped: [...Object.keys(s.vars).filter((k) => !uv.has(k)), ...s.facts.filter((f) => !uf.has(f))],
  };
}
export function explore(s0: Scn, cap = 500000) {
  const { s, dropped } = slice(s0);
  const c = compile(s);
  const evs = Object.keys(s.events);
  const nv = c.V.length;
  const enc = (x: St) => {
    let k = x.e;
    k = k * c.G.length + x.g;
    for (let i = 0; i < nv; i++) k = k * 11 + x.v[i]!;
    k = k * 2 ** c.F.length + x.f;
    k = k * 2 ** c.on.length + x.o;
    return k * 2 ** c.fl.length + x.fl;
  };
  const id = new Map<number, number>();
  const st: St[] = [c.init];
  const par: number[] = [-1];
  const pev: number[] = [-1];
  const next: Int32Array[] = [];
  id.set(enc(c.init), 0);
  const ran: string[] = [];
  const ranS = new Set<string>();
  let uns = false;
  for (let h = 0; h < st.length; h++) {
    const x = st[h]!;
    const row = new Int32Array(evs.length).fill(-1);
    next.push(row);
    if (x.e) continue;
    for (let j = 0; j < evs.length; j++) {
      ran.length = 0;
      const n = c.step(x, evs[j]!, ran);
      for (const r of ran) ranS.add(r);
      if (!n) {
        uns = true;
        continue;
      }
      const k = enc(n);
      let i = id.get(k);
      if (i === undefined) {
        i = st.length;
        id.set(k, i);
        st.push(n);
        par.push(h);
        pev.push(j);
        if (i > cap) return { tooBig: true, n: i, dropped } as any;
      }
      row[j] = i;
    }
  }
  // reverse distance to kinds
  const N = st.length;
  const deg = new Int32Array(N + 1);
  for (const r of next) for (const t of r) if (t >= 0) deg[t + 1]++;
  for (let i = 0; i < N; i++) deg[i + 1] += deg[i]!;
  const pos = deg.slice();
  const rv = new Int32Array(deg[N]!);
  const re = new Uint8Array(deg[N]!);
  next.forEach((r, h) =>
    r.forEach((t, j) => {
      if (t >= 0) {
        re[pos[t]!] = j;
        rv[pos[t]!++] = h;
      }
    }),
  );
  const dist = (kinds: string[], allow: (e: string) => boolean) => {
    const d = new Int32Array(N).fill(-1);
    const q: number[] = [];
    st.forEach((x, i) => {
      if (x.e && kinds.includes(s.endings[c.E[x.e - 1]!]!)) {
        d[i] = 0;
        q.push(i);
      }
    });
    for (let h = 0; h < q.length; h++) {
      const t = q[h]!;
      for (let p = deg[t]!; p < deg[t + 1]!; p++) {
        const f = rv[p]!;
        if (d[f]! < 0 && allow(evs[re[p]!]!)) {
          d[f] = d[t]! + 1;
          q.push(f);
        }
      }
    }
    return d;
  };
  return { tooBig: false, n: N, dropped, st, par, pev, evs, c, ranS, uns, dist, id, enc, next };
}
