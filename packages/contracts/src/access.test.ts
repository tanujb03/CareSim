/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { allowed, allowedToGuest, errorsOf } from './access.ts';
import { COMMON_ERRORS, ERRORS, ErrorAnswer, errorWordingKey } from './errors.ts';
import { PERMISSIONS } from './permissions.ts';
import { RATE_LIMITS } from './rate-limits.ts';
import { ROUTE_IDS, ROUTES } from './routes.ts';
import { Role } from './shapes/account.ts';

const doc = (name: string) => readFileSync(new URL(`../../../docs/${name}`, import.meta.url), 'utf8');
const section = (text: string, from: string, to: string) => text.split(from)[1]?.split(to)[0] ?? '';
const table = (text: string) =>
  text
    .split('\n')
    .filter((l) => l.startsWith('| '))
    .slice(1)
    .map((l) =>
      l
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    );

const ROLES = Role.options;
const DESIGN = table(section(doc('02-system-design.md'), '### 17.2', '**Separation'));

/**
 * Cells where the design's table says no and the route list says yes. Both routes are for "signed in" in the
 * contract. Reported to the lead in S1-03; nobody reaches anything but their own data through them.
 */
const EXPLAINED: Record<string, string> = {
  'Delete own account: assessor': 'me.delete is open to everyone signed in',
  'Delete own account: supervisor': 'me.delete is open to everyone signed in',
  'Delete own account: operator': 'me.delete is open to everyone signed in',
  'Export records: reviewer': 'me.export gives people a copy of their own data, not records',
  'Export records: assessor': 'me.export gives people a copy of their own data, not records',
  'Export records: supervisor': 'me.export gives people a copy of their own data, not records',
  'Export records: operator': 'me.export gives people a copy of their own data, not records',
};

describe('the permission table of the design, section 17.2', () => {
  test('is the same as our data', () => {
    const ours = PERMISSIONS.map((row) => [row.action, ...ROLES.map((role) => row.who[role] ?? '–')]);
    expect(ours).toEqual(DESIGN);
    expect(DESIGN).toHaveLength(25);
  });

  test('each cell agrees with the routes, except those explained', () => {
    const different = PERMISSIONS.flatMap((row) =>
      ROLES.filter((role) => {
        const says = row.who[role] !== undefined;
        return 'together' in row
          ? row.together.some((id) => allowed(role, id)) !== says
          : row.routes.some((id) => allowed(role, id) !== says);
      }).map((role) => `${row.action}: ${role}`),
    );
    expect(different.sort()).toEqual(Object.keys(EXPLAINED).sort());
  });
});

describe('who may call what', () => {
  test('INV-09 a stranger reaches only the five public routes', () =>
    expect(ROUTE_IDS.filter((id) => allowed('public', id))).toEqual(
      ROUTE_IDS.filter((id) => ROUTES[id].scope === 'public'),
    ));
  test('every route has someone who may call it', () =>
    expect(ROUTE_IDS.filter((id) => !ROLES.some((role) => allowed(role, id)))).toEqual([]));
  test('one role never gives another', () => {
    expect(allowed('trainer', 'versions.decide')).toBe(false);
    expect(allowed('manager', 'attempts.transcript')).toBe(false);
    expect(allowed('operator', 'review.get')).toBe(false);
  });
  test('a guest cannot use what is closed to guests', () => {
    expect(allowedToGuest('manager', 'batches.create')).toBe(true);
    expect(allowedToGuest('manager', 'people.invite')).toBe(false);
    expect(ROUTE_IDS.filter((id) => !ROUTES[id].guests && ROLES.some((r) => allowedToGuest(r, id)))).toEqual([]);
  });
});

describe('errors, section 7 of the contract', () => {
  const contract = section(doc('03-api-contract.md'), '## 7. Errors', '## 8.');
  test('are the same as our data', () => {
    const rows = table(section(contract, '### 7.2', '\n---')).map(([code, status, retry]) => [
      code?.replaceAll('`', ''),
      Number(status),
      retry,
    ]);
    expect(Object.entries(ERRORS).map(([code, e]) => [code, e.status, e.retry])).toEqual(rows);
  });
  test('the common ones are the same', () => {
    const line = section(contract, '### 7.1', 'Every route that accepts');
    expect([...line.matchAll(/`([A-Z_]+)`/g)].map((m) => m[1])).toEqual([...COMMON_ERRORS]);
  });
  test('every error is used by some route', () => {
    const used = new Set(ROUTE_IDS.flatMap(errorsOf));
    expect(Object.keys(ERRORS).filter((code) => !used.has(code as keyof typeof ERRORS))).toEqual([]);
  });
  test('INV-10 every critical route can ask for a confirmation and refuse the Copilot', () => {
    for (const id of ROUTE_IDS)
      expect(errorsOf(id).includes('CONFIRMATION_REQUIRED') && errorsOf(id).includes('COPILOT_FORBIDDEN'), id).toBe(
        ROUTES[id].critical,
      );
  });
  test('a route that takes an ID may say it is in use', () => {
    expect(errorsOf('review.comment')).toContain('ID_IN_USE');
    expect(errorsOf('goals.update')).not.toContain('ID_IN_USE');
  });
  test('have one form, and a key for their words', () => {
    const error = { code: 'ATTEMPT_OPEN', message: 'x', retry: 'no', requestId: '01J', details: { attemptId: 'x' } };
    expect(ErrorAnswer.safeParse(error).success).toBe(true);
    expect(ErrorAnswer.safeParse({ ...error, code: 'OOPS' }).success).toBe(false);
    expect(errorWordingKey('ATTEMPT_OPEN')).toBe('errors.ATTEMPT_OPEN');
  });
});

describe('rate limits, section 8 of the contract', () => {
  const rows = table(section(doc('03-api-contract.md'), '## 8. Rate limits', '\n---'));
  const SECONDS = { minute: 60, hour: 3600, day: 86_400 };
  test('are the same as our data', () => {
    expect(rows.map(([group]) => group?.replaceAll('`', ''))).toEqual(Object.keys(RATE_LIMITS));
    for (const [group, limit = ''] of rows) {
      const first = limit.match(/^(\d+) (?:visits )?an? (minute|hour|day)/);
      const windows = RATE_LIMITS[group?.replaceAll('`', '') as keyof typeof RATE_LIMITS];
      const wanted = first && { max: Number(first[1]), seconds: SECONDS[first[2] as keyof typeof SECONDS] };
      if (wanted) expect(windows[0], limit).toMatchObject(wanted);
      else expect(windows, limit).toEqual([]);
    }
  });
  test('wrong sign-ins from one address: 60 in 10 minutes, and right ones never count', () =>
    expect(RATE_LIMITS.signin[1]).toEqual({ max: 60, seconds: 600, per: 'address', wrongOnly: true }));
});
