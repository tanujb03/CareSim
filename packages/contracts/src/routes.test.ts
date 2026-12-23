/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import { type AnswerOf, type RequestOf, ROUTE_IDS, ROUTES, type RouteEntry } from './routes.ts';
import type { Me } from './shapes/account.ts';
import { SHAPES } from './shapes/index.ts';

const doc = (name: string) => readFileSync(new URL(`../../../docs/${name}`, import.meta.url), 'utf8');
type Listed = { id: string } & Record<string, unknown>;
const LISTED: Listed[] = JSON.parse(doc('03-api-routes.json'));
const list: RouteEntry[] = Object.values(ROUTES);

/** What only the code knows: the shapes, and the status that follows from them. */
const OWN = new Set(['params', 'query', 'body', 'output', 'status']);

function differences(ours: readonly RouteEntry[], theirs: readonly Listed[]): string[] {
  const facts = (r: object) => Object.fromEntries(Object.entries(r).filter(([k]) => !OWN.has(k)));
  const a = new Map(ours.map((r) => [r.id, facts(r)]));
  const b = new Map(theirs.map((r) => [r.id, facts(r)]));
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((id) => {
    const [x, y] = [a.get(id), b.get(id)];
    if (!x) return [`${id} is only in the document`];
    if (!y) return [`${id} is only in the code`];
    return [...new Set([...Object.keys(x), ...Object.keys(y)])]
      .filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]))
      .map((k) => `${id}.${k}`);
  });
}

describe('routes.ts and 03-api-routes.json', () => {
  test('are the same 128 routes, in 13 groups', () => {
    expect(differences(list, LISTED)).toEqual([]);
    expect(list).toHaveLength(128);
    expect(new Set(list.map((r) => r.module)).size).toBe(13);
    expect(ROUTE_IDS.filter((id) => ROUTES[id].id !== id)).toEqual([]);
  });

  const changes: Record<string, unknown> = {
    method: 'PUT',
    path: '/api/v1/elsewhere',
    roles: ['trainee'],
    scope: 'platform',
    errors: ['AI_BUSY'],
    critical: false,
    copilot: 'allowed',
    device: true,
    guests: false,
    audit: false,
    limit: 'read',
    module: 'Speech',
  };
  test('every fact in the document is one we try to break', () =>
    expect(Object.keys(changes).sort()).toEqual(
      Object.keys(LISTED[0] ?? {})
        .filter((k) => k !== 'id')
        .sort(),
    ));
  test.each(Object.entries(changes))('one changed %s is found, on either side', (field, value) => {
    const id = 'versions.publish';
    const changed = <T extends { id: string }>(rs: readonly T[]) =>
      rs.map((r) => (r.id === id ? { ...r, [field]: value } : r));
    expect(differences(changed(list), LISTED)).toEqual([`${id}.${field}`]);
    expect(differences(list, changed(LISTED))).toEqual([`${id}.${field}`]);
  });
  test('a missing route is found, on either side', () => {
    expect(differences(list.slice(1), LISTED)).toEqual(['auth.signIn is only in the document']);
    expect(differences(list, LISTED.slice(1))).toEqual(['auth.signIn is only in the code']);
  });
});

describe('inputs and outputs, against the tables of section 4', () => {
  const written = (schema: unknown) =>
    schema instanceof z.ZodType ? JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })) : '';
  const rows = [
    ...doc('03-api-contract.md').matchAll(
      /^\| \*\*(\w+\.\w+)\*\*<br>`(\w+) [^`]+` \| [^|]* \| ([^|]*) \| ([^|]*) \| [^|]* \|/gm,
    ),
  ].map((m) => ({ id: m[1] ?? '', send: m[3] ?? '', get: m[4] ?? '' }));
  /** Words in the "Send" column that are values or shapes explained elsewhere, not fields. */
  const NOT_FIELDS: Record<string, string[]> = {
    'assignments.update': ['draft'],
  };

  test('there is a row for each route', () => expect(rows.map((r) => r.id).sort()).toEqual([...ROUTE_IDS].sort()));

  test.each(rows)('$id takes what its row says', ({ id, send }) => {
    const r = list.find((x) => x.id === id);
    const takes = written(r?.query) + written(r?.body);
    const names = [...send.matchAll(/`(\w+)`/g)].map((m) => m[1] ?? '');
    const missing = names.filter((n) => !takes.includes(`"${n}"`) && !NOT_FIELDS[id]?.includes(n));
    expect(missing).toEqual([]);
    expect(r?.query !== undefined || r?.body !== undefined).toBe(
      send.trim() !== '–' || /Page of/.test(rows.find((x) => x.id === id)?.get ?? ''),
    );
  });

  test.each(rows)('$id gives back what its row says', ({ id, get }) => {
    const output = list.find((x) => x.id === id)?.output;
    if (get.startsWith('Nothing')) return expect(output).toEqual({ kind: 'nothing' });
    if (get.startsWith('Stream')) return expect(output).toMatchObject({ kind: 'stream' });
    if (/^(JPEG|CSV|Audio|One ZIP)/.test(get)) return expect(output).toMatchObject({ kind: 'file' });
    const gives = written(output);
    const page = get.match(/^Page of (\w+)/);
    if (page) {
      expect(gives).toContain('"next"');
      expect(gives).toContain(
        written(SHAPES[page[1] as keyof typeof SHAPES])
          .replace(/^\{"\$schema":"[^"]*",/, '')
          .slice(0, 60),
      );
    }
    const only = get.match(/^([A-Z]\w+)(?:[.,:]|$| with)/)?.[1];
    if (only && only in SHAPES && !/ with |, one-time|, and what/.test(get)) {
      const wanted = z.toJSONSchema(SHAPES[only as keyof typeof SHAPES], { io: 'input' });
      const fields = Object.keys(wanted.properties ?? {});
      expect(fields.filter((f) => !gives.includes(`"${f}"`))).toEqual([]);
    }
  });
});

describe('every route', () => {
  test('has a schema for exactly the values in its path', () => {
    for (const r of list) {
      const inPath = [...r.path.matchAll(/:(\w+)/g)].map((m) => m[1]);
      const named = r.params instanceof z.ZodObject ? Object.keys(r.params.shape) : [];
      expect(named, r.id).toEqual(inPath);
    }
  });
  test('has its own method and path', () =>
    expect(new Set(list.map((r) => `${r.method} ${r.path.replace(/:\w+/g, ':')}`)).size).toBe(128));
  test('refuses unknown fields', () => {
    for (const r of list)
      for (const input of [r.query, r.body])
        if (input instanceof z.ZodType)
          expect(JSON.stringify(input.safeParse({ mistyped: 1 }).error?.issues), r.id).toContain('unrecognized_keys');
  });
  test('GET sends no body; 204 means nothing', () => {
    for (const r of list) {
      if (r.method === 'GET') expect(r.body, r.id).toBeUndefined();
      expect(r.status === 204, r.id).toBe('kind' in r.output && r.output.kind === 'nothing');
    }
  });
});

describe('rules that must never be broken', () => {
  test('INV-10 a critical route is never open to the Copilot, never a GET, and always for someone signed in', () => {
    const critical = list.filter((r) => r.critical);
    // The critical actions of SDD 14.5, in its order.
    const named = [
      ...['versions.publish', 'versions.suspend', 'versions.restore', 'versions.retire', 'versions.decide'],
      ...['review.override', 'review.complete', 'review.completeGroup', 'attempts.finish', 'attempts.abandon'],
      ...['people.invite', 'centres.create', 'centres.managerLink', 'people.remove', 'people.setRoles'],
      ...['me.share', 'attempts.share', 'grants.create', 'export.records', 'me.export'],
      ...['me.delete', 'attempts.delete', 'versions.discard', 'me.giveConsent', 'me.withdrawConsent'],
    ];
    expect(critical.map((r) => r.id).sort()).toEqual(named.sort());
    expect(critical.filter((r) => r.copilot !== 'prepare-only' || r.method === 'GET' || r.scope === 'public')).toEqual(
      [],
    );
    expect(list.filter((r) => r.copilot === 'prepare-only' && !r.critical)).toEqual([]);
  });
  test('INV-09 no request can name a centre: the server takes it from the session', () => {
    for (const r of list)
      for (const input of [r.params, r.query, r.body])
        if (input instanceof z.ZodType)
          expect(JSON.stringify(z.toJSONSchema(input, { io: 'input', unrepresentable: 'any' })), r.id).not.toMatch(
            /"centre(Id)?":/,
          );
  });
  test('INV-09 only signing in and health are outside a scope', () =>
    expect(list.filter((r) => r.scope === 'public').map((r) => r.id)).toEqual([
      'auth.signIn',
      'auth.activate',
      'auth.guest',
      'health.live',
      'health.ready',
    ]));
});

test('the types follow the list', () => {
  expectTypeOf<AnswerOf<'me.get'>>().toEqualTypeOf<Me>();
  expectTypeOf<RequestOf<'me.get'>['body']>().toEqualTypeOf<undefined>();
  expectTypeOf<RequestOf<'versions.create'>['body']>().toEqualTypeOf<{ from: number }>();
  expectTypeOf<AnswerOf<'attempts.turn'>['accepted']>().toEqualTypeOf<{ turnId: string }>();
  expectTypeOf<AnswerOf<'auth.signOut'>>().toEqualTypeOf<undefined>();
});
