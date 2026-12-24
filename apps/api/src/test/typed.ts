import type { Db } from 'mongodb';
import type { Session } from '../http/session.ts';

/** What the page fills in, and nobody types. */
const NOT_TYPED = ['route', 'path', 'bodyHash', 'purpose', 'language'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Shorter words are also parts of others, so they are compared as a whole. */
const LONG = 4;

type Call = { readonly cookie: string; readonly as: Session | undefined; readonly body: string | undefined };
type Answer = { readonly cookies: readonly string[]; readonly text: string };

function* stringsIn(value: unknown, field = ''): Generator<string> {
  if (typeof value === 'string') yield* NOT_TYPED.includes(field) || UUID.test(value) || !value.trim() ? [] : [value];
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
const isTrainee = (roles: readonly string[]) => roles.length > 0 && roles.every((role) => role === 'trainee');
const sessionIn = (cookies: string) => /(?:^|; )cs_session=([^;]+)/.exec(cookies)?.[1];

/**
 * Remembers everything that trainees sent to the test servers of one test file, and looks for it in the audit log.
 * Somebody who is not signed in counts as a trainee, so that a wrong PIN is looked for too.
 */
export function createTyped() {
  const typed = new Set<string>();
  const rolesOf = new Map<string, readonly string[]>();
  return {
    heard({ cookie, as, body }: Call, { cookies, text }: Answer): void {
      const answer = jsonOf(text) as {
        memberships?: unknown;
        active?: { roles: string[] };
        code?: string;
      } | null;
      const own = sessionIn(cookies.join('; ')) ?? sessionIn(cookie);
      if (own && answer?.memberships) rolesOf.set(own, answer.active?.roles ?? []);
      const roles = as?.roles ?? (own === undefined ? undefined : rolesOf.get(own));
      if (body === undefined || (roles && !isTrainee(roles))) return;
      // Turned away at the door: no code of ours has seen the words.
      if (answer?.code === 'FORBIDDEN' || answer?.code === 'UNAUTHENTICATED') return;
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
        const written = [...stringsIn([action, target, before, after]), ...names];
        return [...typed]
          .filter((one) => written.some((it) => it === one || (one.length >= LONG && it.includes(one))))
          .map((one) => `${action} ${_id}: "${one}"`);
      });
    },
  };
}
