// Takes the still pictures of the Low level from the moving room itself, so that they always match it.
// Start the page first (pnpm --filter @caresim/web exec next dev --port 3310), then: node apps/web/stills.mjs [address]
// Writes packages/scene/assets/stills/ and the list packages/scene/src/stills.gen.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const page_ = `${process.argv[2] ?? 'http://localhost:3310'}/dev/room`;
const SCENE = join(import.meta.dirname, '../../packages/scene');
const OUT = join(SCENE, 'assets/stills');
// One for each step of trust and each cue of scenario 1, and what he does at each step without a cue.
const CUES = ['wary', 'looks_to_window', 'looks_down', 'looks_up', 'settled', 'open_hands'];
// How he sits at each step before the cue comes: STEPS in packages/scene/src/poses.ts.
const AT_STEP = ['wary', 'glances_at_you', 'looks_up', 'settled', 'open_hands'];
const SHAPES = { phone: { width: 390, height: 520, sharp: 1.6 }, wide: { width: 1280, height: 696, sharp: 1 } };
const LIMIT = 60_000;

const wanted = [];
for (let step = 1; step <= 5; step++)
  for (const cue of [...CUES, ...(step === 2 ? ['glances_at_you'] : [])])
    for (const shape of Object.keys(SHAPES)) wanted.push({ step, cue, shape });

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const sizes = [];
const queue = [...wanted];
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    const page = await browser.newPage();
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { step, cue, shape } = next;
      const { width, height, sharp } = SHAPES[shape];
      await page.setViewportSize({ width: Math.round(width * sharp), height: Math.round(height * sharp) });
      await page.goto(`${page_}?bare&level=high&warmth=${(step - 1) / 4}&from=${AT_STEP[step - 1]}&cue=${cue}&ms=9000`);
      await page.waitForSelector('[data-room=moving]', { timeout: 60_000 });
      await page.waitForTimeout(200);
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
        [png, LIMIT],
      );
      writeFileSync(join(OUT, `${step}-${cue}-${shape}.webp`), Buffer.from(webp));
      sizes.push(webp.length);
    }
  }),
);
await browser.close();
const names = wanted.map(({ step, cue, shape }) => `${step}-${cue}-${shape}`).sort();
writeFileSync(
  join(SCENE, 'src/stills.gen.ts'),
  `// Made by apps/web/stills.mjs. Do not edit.
export const STILLS: Readonly<Record<string, string>> = {
${names.map((n) => `  '${n}': new URL('../assets/stills/${n}.webp', import.meta.url).href,`).join('\n')}
};
`,
);
const sum = sizes.reduce((a, b) => a + b, 0);
console.log(
  `${sizes.length} pictures, ${Math.round(sum / 1000)} KB together, largest ${Math.round(Math.max(...sizes) / 1000)} KB`,
);
