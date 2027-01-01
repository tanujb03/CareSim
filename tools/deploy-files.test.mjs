import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ROOT } from './files.mjs';

/** Without the lines that are only remarks. */
const read = (file) => readFileSync(ROOT + file, 'utf8').replace(/^\s*#.*\n/gm, '');
const all = (text, pattern) => [...text.matchAll(pattern)].map(([, value]) => value);
/** What starts a workflow: the names one step in, under "on:". */
const startsOf = (workflow) => all(/^on:\n((?: .*\n|\n)+)/m.exec(workflow)?.[1] ?? '', /^ {2}([a-z_]+):/gm);

test('INV-18 nothing in render.yaml costs money: one service, on the free plan, and no disk, database or copy of it', () => {
  const render = read('render.yaml');
  expect(all(render, /^( {2}- type: .*)$/gm)).toEqual(['  - type: web']);
  expect(all(render, /^\s*plan: (.*?)\s*(?:#.*)?$/gm)).toEqual(['free']);
  expect(
    render.match(
      /^\s*-?\s*(databases|disk|scaling|numInstances|previews|previewPlan|pullRequestPreviewsEnabled|envVarGroups|projects):/gm,
    ),
  ).toBeNull();
});

test('INV-18 neither Render nor Vercel deploys by itself, and the workflow starts by hand only', () => {
  expect(all(read('render.yaml'), /^\s*autoDeployTrigger: (.*)$/gm)).toEqual(['"off"']);
  expect(JSON.parse(read('apps/web/vercel.json')).git).toEqual({ deploymentEnabled: false });
  expect(startsOf(read('.github/workflows/deploy.yml'))).toEqual(['workflow_dispatch']);
  const others = readdirSync(`${ROOT}.github/workflows`).filter((file) => file !== 'deploy.yml');
  for (const file of others) expect(read(`.github/workflows/${file}`), file).not.toMatch(/RENDER_|VERCEL_|deploy/);
});

test('every setting that render.yaml names is one that the API reads, and none has its value there', () => {
  const [render, example] = [read('render.yaml'), read('.env.example')];
  const names = all(render, /^\s*- key: (.*)$/gm);
  expect(names).toHaveLength(9);
  for (const name of names) expect(example).toContain(`${name}=`);
  expect(render).not.toMatch(/^\s*value:/m);
});

test('the API does not run as root, and only what its image needs is sent to the build', () => {
  const last =
    read('apps/api/Dockerfile')
      .split(/^FROM /m)
      .at(-1) ?? '';
  expect(all(last, /^USER (.*)$/gm)).toEqual(['node']);
  const ignore = read('.dockerignore').trim().split('\n');
  expect(ignore[0]).toBe('*');
  expect(ignore.filter((line) => line.startsWith('!')).sort()).toEqual([
    ...[
      '!apps/api',
      '!content/demo',
      '!content/frameworks',
      '!content/scenarios',
      '!package.json',
      '!packages',
      '!pnpm-lock.yaml',
      '!pnpm-workspace.yaml',
      '!tsconfig.base.json',
    ],
  ]);
  expect(ignore).toContain('**/.env*');
});
