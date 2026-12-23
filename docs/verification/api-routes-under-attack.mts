// A server built only from 03-api-routes.json, then attacked over real HTTP. Not production code.
import express from 'express';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';

type R = {
  id: string;
  method: string;
  path: string;
  roles: string[];
  scope: string;
  critical: boolean;
  copilot: string;
  device: boolean;
  guests: boolean;
};
const routes: R[] = JSON.parse(readFileSync(process.argv[2] ?? '03-api-routes.json', 'utf8'));
const EDGE = 'edge-secret',
  ORIGIN = 'https://caresim.test',
  KEY = 'server-key';
const sha = (b: string) => createHash('sha256').update(b).digest('hex');
const keyed = (b: string) => createHmac('sha256', KEY).update(b).digest('hex');
type S = { user: string; roles: string[]; centre: string; guest: boolean; csrf: string };
const sessions = new Map<string, S>();
const codes = new Map<string, { user: string; route: string; path: string; hash: string; until: number }>();
const items: Record<string, { centre: string; key: string; no: string }> = {
  mine: { centre: 'A', key: 'good', no: '2' },
  other: { centre: 'B', key: 'good', no: '2' },
};
const app = express();
app.use(express.raw({ type: () => true, limit: '3mb' }));
const fail = (res: express.Response, http: number, code: string) =>
  void res.status(http).json({ code, retry: 'no', requestId: randomUUID() });

for (const r of routes) {
  (app as any)[r.method.toLowerCase()](r.path, (q: express.Request, res: express.Response) => {
    const health = r.id.startsWith('health');
    if (health) return res.json({ ok: true });
    if (q.get('x-caresim-edge') !== EDGE) return fail(res, 403, 'EDGE_REQUIRED');
    if (r.method !== 'GET' && q.get('origin') !== ORIGIN) return fail(res, 403, 'CSRF_FAILED');
    const body = Buffer.isBuffer(q.body) ? q.body.toString() : '';
    if (r.scope !== 'public') {
      const s = sessions.get(/cs_session=([^;]+)/.exec(q.get('cookie') ?? '')?.[1] ?? '');
      if (!s) return fail(res, 401, 'UNAUTHENTICATED');
      if (r.method !== 'GET' && q.get('x-anti-forgery') !== s.csrf) return fail(res, 403, 'CSRF_FAILED');
      if (s.guest && !r.guests) return fail(res, 403, 'FORBIDDEN');
      if (!r.roles.includes('signed in') && !r.roles.some((x) => s.roles.includes(x)))
        return fail(res, 403, 'FORBIDDEN');
      const id = q.params.id as string | undefined;
      const item = id ? items[id] : undefined;
      if (id && (!item || (item.centre !== s.centre && r.scope !== 'platform')))
        return fail(res, 404, 'NOT_FOUND');
      if (r.device && (q.get('x-device-key') !== item?.key || q.get('x-device-no') !== item?.no))
        return fail(res, 409, 'DEVICE_MOVED');
      if (r.copilot !== 'allowed' && q.get('x-acting') === 'copilot')
        return fail(res, 403, 'COPILOT_FORBIDDEN');
      if (r.id === 'me.confirm') {
        const b = JSON.parse(body);
        const code = randomUUID();
        codes.set(code, {
          user: s.user,
          route: b.route,
          path: b.path,
          hash: keyed(b.bodyHash),
          until: Date.now() + 120_000,
        });
        return res.json({ code });
      }
      if (r.critical) {
        const given = q.get('x-confirm');
        if (!given) return fail(res, 428, 'CONFIRMATION_REQUIRED');
        const c = codes.get(given);
        codes.delete(given);
        if (
          !c ||
          c.user !== s.user ||
          c.route !== r.id ||
          c.path !== q.path ||
          c.hash !== keyed(sha(body)) ||
          c.until < Date.now()
        )
          return fail(res, 403, 'CONFIRMATION_INVALID');
      }
    }
    res.json({ reached: r.id });
  });
}
const server = app.listen(0);
const port = (server.address() as any).port;
const agent = new http.Agent({ keepAlive: true, maxSockets: 40 });
let calls = 0;
const call = (method: string, path: string, h: Record<string, string>, body = '') =>
  new Promise<{ status: number; body: any }>((ok, no) => {
    calls++;
    const q = http.request(
      {
        port,
        method,
        path,
        agent,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...h },
      },
      (r) => {
        let t = '';
        r.on('data', (d) => (t += d));
        r.on('end', () => {
          try {
            ok({ status: r.statusCode!, body: JSON.parse(t) });
          } catch {
            ok({ status: r.statusCode!, body: t });
          }
        });
      },
    );
    q.on('error', no);
    q.end(body);
  });
const login = (roles: string[], guest = false, centre = 'A') => {
  const t = randomUUID(),
    csrf = randomUUID();
  sessions.set(t, { user: t, roles, centre, guest, csrf });
  return {
    cookie: `cs_session=${t}`,
    'x-anti-forgery': csrf,
    origin: ORIGIN,
    'x-caresim-edge': EDGE,
    'x-device-key': 'good',
    'x-device-no': '2',
  };
};
const at = (r: R, id = 'mine') => r.path.replace(':id', id).replace(/:\w+/g, '1');
const confirm = async (h: any, r: R, path: string, body: string) =>
  (await call('POST', '/api/v1/confirmations', h, JSON.stringify({ route: r.id, path, bodyHash: sha(body) })))
    .body.code as string;
const full = async (r: R, h: any, id = 'mine', body = '{"a":1}') => {
  const b =
    r.method === 'GET'
      ? ''
      : r.id === 'me.confirm'
        ? JSON.stringify({ route: 'x', path: 'x', bodyHash: 'x' })
        : body;
  const p = at(r, id);
  const x = r.critical ? { 'x-confirm': await confirm(h, r, p, b) } : {};
  return call(r.method, p, { ...h, ...x }, b);
};
const tally: Record<string, [number, number, string[]]> = {};
const expect = (name: string, ok: boolean, what: string) => {
  const t = (tally[name] ??= [0, 0, []]);
  t[0]++;
  if (!ok) {
    t[1]++;
    t[2].push(what);
  }
};
const ROLES = ['trainee', 'trainer', 'reviewer', 'manager', 'assessor', 'supervisor', 'operator'];
const priv = routes.filter((r) => r.scope !== 'public');

for (const r of priv) {
  const allowed = (x: string) => r.roles.includes('signed in') || r.roles.includes(x);
  for (const role of ROLES) {
    const a = await full(r, login([role]));
    expect(
      'Each role on each route',
      allowed(role) ? a.status === 200 : a.body.code === 'FORBIDDEN',
      `${role} ${r.id} ${a.status}`,
    );
  }
  const g = await full(r, login(['trainee', 'trainer', 'reviewer', 'manager'], true));
  const should =
    r.guests &&
    (r.roles.includes('signed in') ||
      r.roles.some((x) => ['trainee', 'trainer', 'reviewer', 'manager'].includes(x)));
  expect(
    'Guest on each route',
    should ? g.status === 200 : g.body.code === 'FORBIDDEN',
    `${r.id} ${g.status}`,
  );
  const h = login(ROLES);
  const { cookie, ...anon } = h;
  expect(
    'Stranger on each route',
    (await call(r.method, at(r), anon, '{}')).body.code === 'UNAUTHENTICATED',
    r.id,
  );
  const { 'x-caresim-edge': _e, ...direct } = h;
  expect(
    'Skipping the web app',
    (await call(r.method, at(r), direct, '{}')).body.code === 'EDGE_REQUIRED',
    r.id,
  );
  if (r.path.includes(':id') && r.scope !== 'platform') {
    const x = await full(r, h, 'other');
    const y = await full(r, h, 'nothing');
    expect(
      "Another centre's item looks the same as nothing",
      x.status === 404 &&
        JSON.stringify({ ...x.body, requestId: 0 }) === JSON.stringify({ ...y.body, requestId: 0 }),
      `${r.id} ${x.status}`,
    );
  }
  if (r.method !== 'GET') {
    expect(
      'No anti-forgery value',
      (await call(r.method, at(r), { ...h, 'x-anti-forgery': 'x' }, '{}')).body.code === 'CSRF_FAILED',
      r.id,
    );
    expect(
      'Sent from another website',
      (await call(r.method, at(r), { ...h, origin: 'https://evil.test' }, '{}')).body.code === 'CSRF_FAILED',
      r.id,
    );
  }
  if (r.device)
    for (const bad of [{ 'x-device-key': 'old' }, { 'x-device-no': '1' }])
      expect(
        'Old or missing device key',
        (await full(r, { ...h, ...bad })).body.code === 'DEVICE_MOVED',
        r.id,
      );
  if (r.copilot !== 'allowed')
    expect(
      'Copilot on closed routes',
      (await call(r.method, at(r), { ...h, 'x-acting': 'copilot' }, r.method === 'GET' ? '' : '{}')).body
        .code === 'COPILOT_FORBIDDEN',
      r.id,
    );
  if (r.critical) {
    const p = at(r),
      b = '{"a":1}';
    expect('Critical: no code', (await call(r.method, p, h, b)).body.code === 'CONFIRMATION_REQUIRED', r.id);
    expect(
      'Critical: contents changed',
      (await call(r.method, p, { ...h, 'x-confirm': await confirm(h, r, p, b) }, '{"a":2}')).body.code ===
        'CONFIRMATION_INVALID',
      r.id,
    );
    const c = await confirm(h, r, p, b);
    const one = await call(r.method, p, { ...h, 'x-confirm': c }, b),
      two = await call(r.method, p, { ...h, 'x-confirm': c }, b);
    expect('Critical: code used twice', one.status === 200 && two.body.code === 'CONFIRMATION_INVALID', r.id);
    expect(
      "Critical: another person's code",
      (await call(r.method, p, { ...h, 'x-confirm': await confirm(login(ROLES), r, p, b) }, b)).body.code ===
        'CONFIRMATION_INVALID',
      r.id,
    );
    if (p.includes('mine')) {
      items.mine2 = items.mine!;
      expect(
        'Critical: code for another item',
        (
          await call(
            r.method,
            p.replace('mine', 'mine2'),
            { ...h, 'x-confirm': await confirm(h, r, p, b) },
            b,
          )
        ).body.code === 'CONFIRMATION_INVALID',
        r.id,
      );
    }
  }
}
let bad = 0;
for (const [k, [n, f, w]] of Object.entries(tally)) {
  bad += f;
  console.log(
    String(n).padStart(5),
    'checks',
    f ? `${f} FAILED` : 'all pass',
    ' ',
    k,
    f ? w.slice(0, 5) : '',
  );
}
console.log(`${routes.length} routes, ${calls} calls, ${bad} failures`);
server.close();
agent.destroy();
