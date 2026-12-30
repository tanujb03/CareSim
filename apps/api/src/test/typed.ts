import { MoveAttempt, ROUTE_IDS, ROUTES, type Role, type RouteEntry } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { mayCall } from '../http/router.ts';
import type { Session } from '../http/session.ts';

/** What the page fills in, and nobody types. */
const NOT_TYPED = ['route', 'path', 'bodyHash', 'purpose', 'language'];
/** The four reasons for moving a visit are chosen from a list, and belong in the audit log. */
const CHOSEN: readonly string[] = MoveAttempt.shape.reason.options;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Shorter words are also parts of others, so they are compared as a whole. */
const LONG = 4;

type Call = {
  readonly method: string;
  readonly path: string;
  readonly cookie: string;
  readonly as: Session | undefined;
  readonly body: string | undefined;
};
type Answer = { readonly cookies: readonly string[]; readonly text: string };

const isOurs = (value: string, field: string): boolean =>
  NOT_TYPED.includes(field) || (field === 'reason' && CHOSEN.includes(value)) || UUID.test(value) || !value.trim();

function* stringsIn(value: unknown, field = ''): Generator<string> {
  if (typeof value === 'string') yield* isOurs(value, field) ? [] : [value];
  else if (typeof value === 'object' && value !== null)
    for (const [name, inner] of Object.entries(value)) yield* stringsIn(inner, Array.isArray(value) ? field : name);
}
function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
/** The same words in another dress: spaces, capitals. */
const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
/** Every three words in a row. They are still there when a number between them was masked. */
const runs = (text: string) => {
  const all = text.split(' ');
  return all.slice(2).map((_, i) => all.slice(i, i + 3).join(' '));
};
/** The whole, a part cut out of it such as a quote, or most of it with something changed. */
function holds(written: string, sent: string): boolean {
  const [it, one] = [plain(written), plain(sent)];
  if (it === one) return true;
  if (one.length >= LONG && it.includes(one)) return true;
  // A role or a status, such as "trainer", is our own word and no quote.
  if (it.length >= LONG && !/^[a-z_]+$/.test(it) && one.includes(it)) return true;
  return runs(one).some((run) => run.length > 2 * LONG && it.includes(run));
}
/** Turned away by the router for their role: no service has seen the words. A service can say FORBIDDEN too. */
function stoppedAtTheDoor(session: Session, { method, path }: Call): boolean {
  const [address = ''] = path.split('?');
  const id = ROUTE_IDS.find((one) => {
    const route: RouteEntry = ROUTES[one];
    return route.method === method && new RegExp(`^${route.path.replace(/:\w+/g, '[^/]+')}$`).test(address);
  });
  return id !== undefined && !mayCall(session, id);
}
const sessionIn = (cookies: string) => /(?:^|; )cs_session=([^;]+)/.exec(cookies)?.[1];

/**
 * Remembers everything that trainees sent to the test servers of one test file, and looks for it in the audit log.
 * Somebody who is not signed in counts as a trainee, so that a wrong PIN is looked for too.
 */
export function createTyped() {
  const typed = new Set<string>();
  const rolesOf = new Map<string, readonly Role[]>();
  return {
    heard(call: Call, { cookies, text }: Answer): void {
      const { cookie, as, body } = call;
      const answer = jsonOf(text) as { allowed?: string[]; active?: { roles: Role[] } } | null;
      const own = sessionIn(cookies.join('; ')) ?? sessionIn(cookie);
      // Me names what somebody may do. Only the operator adds a course, and belongs to no centre.
      if (own && answer?.allowed) {
        const operator: Role[] = answer.allowed.includes('frameworks.create') ? ['operator'] : [];
        rolesOf.set(own, [...(answer.active?.roles ?? []), ...operator]);
      }
      const roles = as?.roles ?? (own === undefined ? undefined : rolesOf.get(own));
      if (body === undefined) return;
      // Somebody with no role is not staff either.
      if (roles && roles.length > 0 && !roles.includes('trainee')) return;
      if (roles && stoppedAtTheDoor({ userId: '', roles }, call)) return;
      for (const one of stringsIn(jsonOf(body))) typed.add(one);
    },

    count: () => typed.size,

    /** Every value and every name of a field, in every entry of every centre. */
    async inAuditOf(db: Db): Promise<string[]> {
      const entries = await db.collection('audit').find().toArray();
      return entries.flatMap(({ _id, action, target, before, after }) => {
        const names: string[] = [];
        JSON.stringify([before, after], (name, value) => {
          names.push(name);
          return value;
        });
        const written = [
          ...stringsIn([target?.id, before, after]),
          ...names.filter((name) => !/^[a-zA-Z]*$/.test(name)),
        ];
        return [...typed]
          .filter((one) => written.some((it) => holds(it, one)))
          .map((one) => `${action} ${_id}: "${one}"`);
      });
    },
  };
}
