// Who may import whom. The same table as docs/02-system-design.md, section 4.1. Change it there first.

export const SCOPE = '@caresim/';

/** Folder: the internal packages it may import. "types" means "import type" only. */
export const MAY_IMPORT = {
  'apps/web': { contracts: true, engine: true, scene: true, ui: true, copilot: true, lang: true },
  'apps/api': { contracts: true, engine: true, ai: true, lang: true },
  'packages/contracts': {},
  'packages/engine': { contracts: 'types' },
  'packages/ai': { contracts: true, lang: true },
  'packages/scene': { contracts: true, ui: true },
  'packages/copilot': { contracts: true, ui: true },
  'packages/ui': {},
  'packages/lang': { contracts: true },
  // These two parts of the API, so that what is measured is what runs.
  evals: { ai: true, engine: true, contracts: true, 'api/practice': true, 'api/copilot': true },
  tests: 'anything',
};

/**
 * Packages that must give the same output for the same input, so they get no outside help at all.
 * The design forbids network, database, date, random and Node modules. A list of forbidden names would
 * always miss one, so this lists what is allowed instead: nothing, and two test tools in test files.
 */
export const CLOSED = { 'packages/engine': { code: [], tests: ['vitest', 'fast-check'] } };
