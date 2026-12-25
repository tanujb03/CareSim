/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openApi } from './openapi.ts';
import { ROUTE_IDS, ROUTES } from './routes.ts';

const made = openApi();
const operations = Object.values(made.paths).flatMap((path) => Object.values(path)) as Record<string, unknown>[];

test('openapi.json is current. If not, run "pnpm openapi"', () => {
  const saved = readFileSync(new URL('../openapi.json', import.meta.url), 'utf8');
  expect(saved === `${JSON.stringify(made, null, 2)}\n`).toBe(true);
});

test('has the version of the API contract', () => {
  const contract = readFileSync(new URL('../../../docs/03-api-contract.md', import.meta.url), 'utf8');
  expect(made.info.version).toBe(/\| Version \| \*\*([\d.]+), locked\*\* \|/.exec(contract)?.[1]);
});

test('holds the 129 routes in 13 groups', () => {
  expect(operations.map((o) => o.operationId).sort()).toEqual([...ROUTE_IDS].sort());
  expect(made.tags).toHaveLength(13);
});

test('every reference leads somewhere', () => {
  const names = [...JSON.stringify(made).matchAll(/"\$ref":"([^"]+)"/g)].map(
    (m) => m[1]?.replace('#/components/', '') ?? '',
  );
  const known = new Set(
    (['schemas', 'responses'] as const).flatMap((kind) =>
      Object.keys(made.components[kind]).map((name) => `${kind}/${name}`),
    ),
  );
  expect(names.length).toBeGreaterThan(100);
  expect([...new Set(names)].filter((name) => !known.has(name))).toEqual([]);
  expect(JSON.stringify(made)).not.toContain('$defs');
});

test('INV-10 exactly the critical routes ask for a confirmation code', () => {
  const asking = operations.filter((o) => JSON.stringify(o.parameters).includes('X-Confirm'));
  expect(asking.map((o) => o.operationId).sort()).toEqual(ROUTE_IDS.filter((id) => ROUTES[id].critical).sort());
});
