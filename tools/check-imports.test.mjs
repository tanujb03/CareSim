import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { importProblems } from './check-imports.mjs';
import { ROOT } from './files.mjs';
import { MAY_IMPORT } from './import-rules.mjs';

const why = (file, text) => importProblems(file, text).map((p) => p.why);

// One allowed and one forbidden import for each package.
const CASES = [
  ['apps/web', "import { x } from '@caresim/scene';", "import { x } from '@caresim/ai';"],
  ['apps/api', "import { x } from '@caresim/ai';", "import { x } from '@caresim/ui';"],
  ['packages/contracts', "import { z } from 'zod';", "import { x } from '@caresim/engine';"],
  ['packages/engine', "import type { X } from '@caresim/contracts';", "import { x } from '@caresim/contracts';"],
  ['packages/ai', "import { x } from '@caresim/lang';", "import { x } from '@caresim/engine';"],
  ['packages/scene', "import { x } from '@caresim/ui';", "import { x } from '@caresim/engine';"],
  ['packages/copilot', "import { x } from '@caresim/contracts';", "import { x } from '@caresim/ai';"],
  ['packages/ui', "import { x } from 'react';", "import { x } from '@caresim/lang';"],
  ['packages/lang', "import { x } from '@caresim/contracts';", "import { x } from '@caresim/ui';"],
  ['evals', "import { x } from '@caresim/engine';", "import { x } from '@caresim/api';"],
];

describe.each(CASES)('%s', (folder, allowed, forbidden) => {
  test('may import what the table allows', () => {
    expect(why(`${folder}/src/a.ts`, allowed)).toEqual([]);
  });
  test('may not import what the table leaves out', () => {
    expect(why(`${folder}/src/a.ts`, forbidden)).toHaveLength(1);
  });
});

test('evals may import the practice module and the Copilot of the API, and nothing else of it', () => {
  expect(why('evals/src/a.ts', "import { x } from '@caresim/api/practice';")).toEqual([]);
  expect(why('evals/src/a.ts', "import { x } from '@caresim/api/copilot';")).toEqual([]);
  expect(why('evals/src/a.ts', "import { x } from '@caresim/api/identity';")).toHaveLength(1);
  expect(why('packages/ai/src/a.ts', "import { x } from '@caresim/api/practice';")).toHaveLength(1);
});

test('tests may import anything, so they have no forbidden case', () => {
  expect(why('tests/src/a.ts', "import { x } from '@caresim/web'; import y from '../../apps/api/src/app.ts';")).toEqual(
    [],
  );
});

test('every folder of the table has a case', () => {
  expect([...CASES.map(([folder]) => folder), 'tests'].sort()).toEqual(Object.keys(MAY_IMPORT).sort());
});

test('the rules are the table in the design, section 4.1', () => {
  const design = readFileSync(`${ROOT}docs/02-system-design.md`, 'utf8');
  for (const [folder, rule] of Object.entries(MAY_IMPORT)) {
    const cell = design.match(new RegExp(`^\\| \`${folder}\` \\|[^|]*\\| ([^|]*) \\|`, 'm'))?.[1];
    const written =
      rule === 'anything'
        ? 'anything'
        : Object.entries(rule)
            .map(([name, how]) => (how === 'types' ? `${name} (types only)` : name))
            .join(', ') || 'nothing internal';
    expect(cell, folder).toBe(written);
  }
});

describe('packages/engine takes nothing from outside', () => {
  test.each([
    ['a Node module', 'node:fs'],
    ['a Node module without its prefix', 'fs/promises'],
    ['network', 'axios'],
    ['database', 'mongodb'],
    ['date', 'date-fns'],
    ['random', 'nanoid'],
  ])('%s', (_what, name) => {
    expect(why('packages/engine/src/a.ts', `import x from '${name}';`)).toHaveLength(1);
    expect(why('packages/engine/src/a.test.ts', `import x from '${name}';`)).toHaveLength(1);
  });
  test('test tools, only in test files', () => {
    expect(why('packages/engine/src/a.test.ts', "import { test } from 'vitest';")).toEqual([]);
    expect(why('packages/engine/src/a.ts', "import { test } from 'vitest';")).toHaveLength(1);
  });
});

describe('ways around the check', () => {
  const file = 'packages/engine/src/a.ts';
  test.each([
    ['re-export', "export * from '@caresim/contracts';"],
    ['named re-export', "export { x } from '@caresim/contracts';"],
    ['import for its effect', "import '@caresim/contracts';"],
    ['types and a value together', "import { type X, y } from '@caresim/contracts';"],
    ['import()', "const x = await import('@caresim/contracts');"],
    ['import() with a template', 'const x = await import(`node:fs`);'],
    ['import() with a hidden name', "const n = 'node:' + 'fs'; const x = await import(n);"],
    ['require()', "const x = require('fs');"],
    ['a path into another package', "import { x } from '../../contracts/src/index.ts';"],
  ])('%s', (_what, text) => {
    expect(why(file, text)).toHaveLength(1);
  });
  test('comments and strings are not imports', () => {
    expect(why(file, "// import x from 'node:fs'\nexport const s = \"import x from 'fs'\";")).toEqual([]);
  });
  test('type-only forms are fine', () => {
    const text =
      "import { type X } from '@caresim/contracts';\nexport type { Y } from '@caresim/contracts';\ntype Z = import('@caresim/contracts').Z;";
    expect(why(file, text)).toEqual([]);
  });
});

test('names the file and the line', () => {
  const [problem] = importProblems('packages/ui/src/a.tsx', "import 'react';\n\nimport { x } from '@caresim/ai';");
  expect(problem).toMatchObject({ file: 'packages/ui/src/a.tsx', line: 3 });
});
