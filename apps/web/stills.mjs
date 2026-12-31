// Takes the still pictures of the Low level from the moving room itself, so that they always match it.
// Start the page first (pnpm --filter @caresim/web exec next dev --port 3310), then: node apps/web/stills.mjs [address] [part of
// a name, to take only those anew]
// Writes packages/scene/assets/stills/ and the list packages/scene/src/stills.gen.ts.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const page_ = `${process.argv[2] ?? 'http://localhost:3310'}/dev/room`;
const [, , , PART = ''] = process.argv;
const SCENE = join(import.meta.dirname, '../../packages/scene');
const OUT = join(SCENE, 'assets/stills');
// For each step of trust: how he can sit in scenario 1, and where he looks meanwhile. "from" comes before "cue", because
// he remembers where the towel is.
const WAYS = {
  wary: 'from=wary&cue=wary',
  'wary--looks_to_window': 'from=wary&cue=looks_to_window',
  'wary--looks_down': 'from=wary&cue=looks_down',
  looks_up: 'from=looks_up&cue=looks_up',
  'looks_up--looks_to_window': 'from=looks_up&cue=looks_to_window',
  'looks_up--looks_down': 'from=looks_up&cue=looks_down',
  open_hands: 'from=open_hands&cue=open_hands',
  settled: 'from=open_hands&cue=settled',
};
// How he sits at a step without a cue, where that is not above: STEPS in packages/scene/src/poses.ts.
const ONLY = {
  2: { glances_at_you: 'from=glances_at_you&cue=glances_at_you' },
  4: { settled_folded: 'from=settled&cue=settled' },
};
// The landing page on a phone (screen LandingPhone): the whole room. He looks down, and then up, as the visit begins.
const WHOLE = [
  ['looks_up', WAYS.looks_up],
  ['looks_up--looks_down', WAYS['looks_up--looks_down']],
];
const SHAPES = { phone: { width: 390, height: 520, sharp: 1.6 }, wide: { width: 1280, height: 696, sharp: 1 } };
const LIMIT = { phone: 28_000, wide: 45_000 };

const wanted = [];
for (let step = 1; step <= 5; step++)
  for (const [name, way] of Object.entries({ ...WAYS, ...ONLY[step] }))
    for (const shape of Object.keys(SHAPES)) {
      wanted.push({ step, name, way, shape });
      // At his level he turns to you, wherever he looked before.
      if (!name.includes('--')) wanted.push({ step, name: `${name}-beside`, way: `${way}&beside`, shape });
    }

for (const [name, way] of WHOLE) wanted.push({ step: 3, name: `${name}-whole`, way: `${way}&whole`, shape: 'phone' });

/** Writes the list that the room reads, and builds the room with it. */
function list(names) {
  const lines = [...names]
    .sort()
    .map((n) => `  '${n}': new URL('../assets/stills/${n}.webp', import.meta.url).href,\n`);
  writeFileSync(
    join(SCENE, 'src/stills.gen.ts'),
    `// Made by apps/web/stills.mjs. Do not edit.\nexport const STILLS: Readonly<Record<string, string>> = {\n${lines.join('')}};\n`,
  );
  execSync('pnpm --filter @caresim/scene run build');
}

mkdirSync(OUT, { recursive: true });
// The moving room needs none of them. An old list could name pictures that are gone, and then the page would not start.
if (!PART) list([]);
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const sizes = [];
const queue = wanted.filter(({ name }) => name.includes(PART));
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    const page = await browser.newPage();
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { step, name, way, shape } = next;
      const { width, height, sharp } = SHAPES[shape];
      await page.setViewportSize({ width: Math.round(width * sharp), height: Math.round(height * sharp) });
      await page.goto(`${page_}?bare&level=high&warmth=${(step - 1) / 4}&${way}&ms=9000`);
      await page.waitForSelector('[data-room=moving]', { timeout: 60_000 });
      await page.waitForTimeout(120);
      const png = (await page.screenshot()).toString('base64');
      const webp = await page.evaluate(
        async ([data, limit]) => {
          const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const canvas = new OffscreenCanvas(picture.width, picture.height);
          canvas.getContext('2d').drawImage(picture, 0, 0);
          for (let quality = 0.82; ; quality -= 0.06) {
            const bytes = new Uint8Array(
              await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer(),
            );
            if (bytes.length <= limit || quality < 0.3) return Array.from(bytes);
          }
        },
        [png, LIMIT[shape]],
      );
      writeFileSync(join(OUT, `${step}-${name}-${shape}.webp`), Buffer.from(webp));
      sizes.push(webp.length);
    }
  }),
);
await browser.close();
list(wanted.map(({ step, name, shape }) => `${step}-${name}-${shape}`));
const sum = sizes.reduce((a, b) => a + b, 0);
console.log(
  `${sizes.length} pictures, ${Math.round(sum / 1000)} KB together, largest ${Math.round(Math.max(...sizes) / 1000)} KB`,
);
