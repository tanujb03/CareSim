/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import { allowed } from './access.ts';
import { type AnswerOf, type RequestOf, ROUTE_IDS, ROUTES, type RouteEntry, type RouteId } from './routes.ts';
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
  test('are the same 129 routes, in 13 groups', () => {
    expect(differences(list, LISTED)).toEqual([]);
    expect(list).toHaveLength(129);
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

  /** Rows that begin with a shape's name but give something more, or less. */
  const ITS_OWN: Record<string, string> = {
    'me.withdrawConsent': 'also what stops working',
    'centres.create': 'also the link',
    'batches.get': 'also its people',
    'frameworks.list': 'a list',
    'attempts.savedTurn': 'a turn as it may be seen during the visit',
    'debrief.get': 'or only that the self-rating is needed',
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
    const page = get.match(/^Page of (\w+)/)?.[1];
    if (page) {
      const items = output instanceof z.ZodObject ? output.shape.items : undefined;
      expect(output instanceof z.ZodObject && 'next' in output.shape).toBe(true);
      return expect(items instanceof z.ZodArray && items.element === SHAPES[page as keyof typeof SHAPES]).toBe(true);
    }
    const named = get.match(/^([A-Z]\w+)/)?.[1] ?? '';
    if (named in SHAPES && !(id in ITS_OWN)) expect(output === SHAPES[named as keyof typeof SHAPES]).toBe(true);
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
    expect(new Set(list.map((r) => `${r.method} ${r.path.replace(/:\w+/g, ':')}`)).size).toBe(129));
  test('refuses unknown fields', () => {
    for (const r of list)
      for (const input of [r.query, r.body])
        if (input instanceof z.ZodType)
          expect(JSON.stringify(input.safeParse({ mistyped: 1 }).error?.issues), r.id).toContain('unrecognized_keys');
  });
  test('is closed at every level: no object lets an unknown field in or out', () => {
    const open: string[] = [];
    const walk = (node: unknown, at: string): void => {
      if (typeof node !== 'object' || node === null) return;
      if ('properties' in node && !('additionalProperties' in node && node.additionalProperties !== undefined))
        open.push(at);
      if ('additionalProperties' in node && JSON.stringify(node.additionalProperties) === '{}') open.push(at);
      for (const [k, v] of Object.entries(node)) walk(v, `${at}.${k}`);
    };
    const see = (shape: unknown, at: string) => {
      if (shape instanceof z.ZodType)
        for (const io of ['input', 'output'] as const) walk(z.toJSONSchema(shape, { io, unrepresentable: 'any' }), at);
    };
    for (const r of list) {
      for (const part of ['params', 'query', 'body', 'output'] as const) see(r[part], `${r.id}.${part}`);
      if ('kind' in r.output && r.output.kind === 'stream')
        for (const [event, data] of Object.entries(r.output.events)) see(data, `${r.id}.${event}`);
    }
    expect(open).toEqual([]);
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
      'batches.archive',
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
            /"centre\w*":/i,
          );
  });
  test('INV-01 no route a trainee may call can answer with the facts never found', () => {
    const answers = (id: RouteId) =>
      JSON.stringify(
        ROUTES[id].output instanceof z.ZodType ? z.toJSONSchema(ROUTES[id].output, { unrepresentable: 'any' }) : {},
      );
    const telling = ROUTE_IDS.filter((id) => answers(id).includes('factsNeverFound'));
    expect(telling).toContain('review.get');
    expect(telling.filter((id) => allowed('trainee', id))).toEqual([]);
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
