import { expect, test } from 'vitest';
import { report } from './packages-report.mjs';

// The shapes are those that pnpm 12.28 printed for lodash 4.17.20 and for this repository.
const hole = (severity, title) => ({
  ...{
    severity,
    title,
    module_name: 'lodash',
    vulnerable_versions: '<4.17.21',
    url: 'https://github.com/advisories/1',
  },
});
const mongodb = { current: '7.10.0', latest: '8.0.0', wanted: '7.10.0', isDeprecated: false };

test('the worst hole comes first, and a name that comes twice is one line', () => {
  const advisories = { 1: hole('moderate', 'Slow | words'), 2: hole('high', 'Command Injection') };
  const text = report(
    { advisories },
    { 'mongodb@7.10.0': mongodb, 'mongodb@7.10.0 (dev)': mongodb, '@types/node': mongodb },
  );
  expect(text).toContain('### Known holes: 2');
  expect(text.indexOf('Command Injection')).toBeLessThan(text.indexOf('Slow \\| words'));
  expect(text).toContain('### Not the newest: 2');
  expect(text).toContain('| mongodb | 7.10.0 | 8.0.0 |  |');
  expect(text).toContain('| @types/node | 7.10.0 | 8.0.0 |  |');
});

test('nothing found is said, and so is an answer that did not come', () => {
  expect(report({ advisories: {} }, {}).match(/None\./g)).toHaveLength(2);
  expect(report(undefined, undefined).match(/pnpm could not ask/g)).toHaveLength(2);
});
