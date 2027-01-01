import type { Step } from '@caresim/copilot/act';
import { expect, type Page, test } from '@playwright/test';
import { doing, look, setSpeed, take, tell } from './hand.ts';
import { signIn } from './people.ts';

// The person is in charge (SDD 14.4): any mouse move of more than 8 px, key, touch or Esc stops it at once.

const NAME = 'दुपारचा वर्ग and a long name to type';
/** Makes a batch, but does not save it. */
const STEPS: Step[] = [
  { do: 'click', control: 'batches.new' },
  { do: 'type', control: 'batches.name', text: NAME },
  { do: 'choose', control: 'batches.trainer.id-1', value: 'on' },
  { do: 'choose', control: 'batches.trainer.id-1', value: 'off' },
];

async function begin(page: Page) {
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  await page.getByRole('checkbox', { name: 'Kavita Deshmukh' }).waitFor();
  await setSpeed(page, 'show_me');
  await page.mouse.move(600, 700);
  // The trainers get their short numbers in the order in which they are seen.
  const trainer = (await look(page))?.controls.find(({ id }) => id.startsWith('batches.trainer.'))?.id ?? '';
  return STEPS.map((step) =>
    'control' in step && step.control.includes('trainer') ? { ...step, control: trainer } : step,
  );
}

/** What anybody would see change if it still did something. */
const picture = (page: Page) =>
  page.evaluate(() => {
    const bird = document.querySelector('.sparrow-page .sparrow')?.getBoundingClientRect();
    const field = document.querySelector<HTMLInputElement>('[data-control="batches.name"]');
    const box = field?.getBoundingClientRect();
    return {
      bird: bird && [Math.round(bird.left), Math.round(bird.top)],
      name: field?.value,
      ticked: document.querySelectorAll('[data-control^="batches.trainer"]:checked').length,
      heading: document.querySelector('aside h2')?.textContent,
      ring: document.querySelector<HTMLElement>('[data-copilot]')?.dataset.control,
      isSeen: Boolean(box && box.top >= 0 && box.bottom <= innerHeight),
    };
  });

const WAYS: Record<string, (page: Page) => Promise<void>> = {
  'the mouse': (page) => page.mouse.move(620, 680),
  Escape: (page) => page.keyboard.press('Escape'),
  'a letter': (page) => page.keyboard.press('q'),
  'the wheel': async (page) => {
    await page.mouse.wheel(0, 1);
    await expect.poll(() => doing(page), { intervals: [20] }).not.toBe('working');
    // The page moves by that pixel a moment later, and the sparrow stays with what it stands on.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  },
};

test('stopped at 20 random moments it does nothing more, hides nothing half done, and then goes on', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const steps = await begin(page);
  const ways = Object.entries(WAYS);
  let stops = 0;
  const poses = new Set<string>();
  const halves = new Set<string>();
  // Whether one falls into the middle of the name is chance, so it goes on until one has.
  const isEnough = () => stops >= 20 && (halves.size > 0 || stops >= 60);
  while (!isEnough()) {
    for (const step of steps) {
      let result: Awaited<ReturnType<typeof take>> | undefined;
      const taken = take(page, step).then((end) => {
        result = end;
      });
      while (!isEnough()) {
        await page.waitForTimeout(150 + Math.random() * 900);
        if (result) break;
        const [name, stop] = ways[stops % ways.length] ?? ways[0] ?? [];
        // Back to where it was, so that the next move is one again.
        await stop?.(page);
        if (result) break;
        // Playwright does not wait until the page has heard the wheel.
        await expect.poll(() => doing(page), { message: `after ${name}`, intervals: [20] }).toBe('paused');
        const at = await picture(page);
        await page.waitForTimeout(250);
        const later = await picture(page);
        expect(later, `after ${name}`).toEqual(at);
        poses.add((await page.locator('.sparrow-page .sparrow').getAttribute('class'))?.replace(/.*--/, '') ?? '');
        if (at.name && at.name !== NAME && NAME.startsWith(at.name)) {
          halves.add(at.name);
          // Half a name is in view, wears the ring, and the sparrow stands on it.
          expect(at).toMatchObject({ isSeen: true, ring: 'batches.name' });
        }
        stops += 1;
        await page.mouse.move(600, 700);
        await tell(page, 'goOn');
      }
      await taken;
      expect(result, JSON.stringify(step)).toEqual({ ok: true });
    }
    const end = await picture(page);
    expect(end).toMatchObject({ name: NAME, ticked: 0, heading: 'New batch' });
  }
  test.info().annotations.push({ type: 'stopped', description: `${[...poses]}; half names: ${[...halves].length}` });
  expect(halves.size).toBeGreaterThan(0);
});

/** Begins to type the name, and gives the page back in the middle of it. */
async function halfway(page: Page) {
  const steps = await begin(page);
  const field = page.getByLabel('Name', { exact: true });
  expect(await take(page, steps[0] as Step)).toEqual({ ok: true });
  await field.waitFor();
  const taken = take(page, steps[1] as Step);
  await expect(field).toHaveValue(/^.{6,20}$/u);
  return { field, taken };
}

test('a move of 8 px or less is no wish to stop', async ({ page }) => {
  const { field, taken } = await halfway(page);
  await page.mouse.move(600, 700);
  await page.mouse.move(605, 706);
  expect(await taken).toEqual({ ok: true });
  await expect(field).toHaveValue(NAME);
});

test('the key or press that stops it does only that', async ({ page }) => {
  const { field, taken } = await halfway(page);
  await page.keyboard.press('q');
  const half = await field.inputValue();
  expect(NAME.startsWith(half)).toBe(true);
  await tell(page, 'goOn');
  await page.waitForTimeout(400);
  // A press without moving first, as with a finger.
  const box = await page.getByRole('row', { name: /^East class/ }).boundingBox();
  await page.mouse.move((box?.x ?? 0) + 40, (box?.y ?? 0) + 20);
  await tell(page, 'goOn');
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.up();
  expect(await doing(page)).toBe('paused');
  await expect(page.getByRole('heading', { name: 'New batch' })).toBeVisible();
  // The next press is an ordinary one, and what was begun for a new batch is still there afterwards.
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'East class' })).toBeVisible();
  await tell(page, 'goOn');
  expect(await taken).toEqual({ ok: false, why: 'page_changed' });
});

test('what the person has typed meanwhile is never typed over', async ({ page }) => {
  const { field, taken } = await halfway(page);
  await page.mouse.move(700, 600);
  await field.fill('My own name');
  await tell(page, 'goOn');
  expect(await taken).toEqual({ ok: false, why: 'page_changed' });
  await expect(field).toHaveValue('My own name');
});

test('stopped for good, half a name goes away again, and the sparrow too', async ({ page }) => {
  const { field, taken } = await halfway(page);
  await page.mouse.move(700, 600);
  await tell(page, 'stop');
  expect(await taken).toEqual({ ok: false, why: 'stopped' });
  await expect(field).toHaveValue('');
  await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(0);
  await expect(page.locator('[data-copilot]')).toHaveCount(0);
});

type Traced = { at: number; bird: number[]; scroll: number; pose: string; seen: number }[];
/** Notes in every frame where the sparrow and the page are, and once more at the very moment of the first key. */
const trace = (page: Page) =>
  page.evaluate(() => {
    const seen: Traced = [];
    const look = (at: number) => {
      const bird = document.querySelector('.sparrow-page .sparrow');
      const { left, top } = bird?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const pose = /sparrow--(\w+)/.exec(bird?.className ?? '')?.[1] ?? '';
      const visible = bird ? Number(getComputedStyle(bird).opacity) : 1;
      return { at, bird: [left, top], scroll: window.scrollY, pose, seen: visible };
    };
    const every = (at: number) => {
      seen.push(look(at));
      requestAnimationFrame(every);
    };
    requestAnimationFrame(every);
    // Heard before the hand hears it: the hand begins to listen only with the next step.
    window.addEventListener('keydown', () => Object.assign(window, { key: look(performance.now()) }), {
      once: true,
      capture: true,
    });
    Object.assign(window, { seen });
  });
/** What was drawn when the key came, and how far anything went after it. */
const afterKey = (page: Page) =>
  page.evaluate(() => {
    const { seen, key } = window as unknown as { seen: Traced; key: Traced[number] };
    const later = seen.filter(({ at }) => at > key.at);
    const far = later.map(({ bird: [x = 0, y = 0] }) => Math.hypot(x - (key.bird[0] ?? 0), y - (key.bird[1] ?? 0)));
    const scrolled = later.map(({ scroll }) => Math.abs(scroll - key.scroll));
    const earlier = seen.filter(({ at }) => at <= key.at).slice(-3);
    const speed = Math.abs((earlier.at(-1)?.scroll ?? 0) - (earlier[0]?.scroll ?? 0));
    return { pose: key.pose, frames: later.length, bird: Math.max(...far), page: Math.max(...scrolled), speed };
  });

test('stopped in the air, it does not move by a single pixel more', async ({ page }) => {
  await begin(page);
  await trace(page);
  const taken = take(page, { do: 'click', control: 'batches.new' });
  await page.waitForFunction(() => document.querySelector('.sparrow-page .sparrow--fly') !== null);
  await page.waitForTimeout(Math.random() * 300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  const { pose, frames, bird } = await afterKey(page);
  expect(pose).toBe('fly');
  expect(frames).toBeGreaterThan(10);
  expect(bird).toBeLessThan(0.5);
  // Then it goes on from there, without a jump, and stays in sight up to the end.
  await page.evaluate(() => Object.assign(window, { onward: performance.now() }));
  await tell(page, 'goOn');
  expect(await taken).toEqual({ ok: true });
  const { jump, left, faintest } = await page.evaluate(() => {
    const { seen, key, onward } = window as unknown as { seen: Traced; key: Traced[number]; onward: number };
    const apart = (a: number[], b: number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));
    const after = seen.filter(({ at }) => at > onward);
    const moving = after.find(({ bird }) => apart(bird, key.bird) > 0.5)?.bird ?? key.bird;
    const end = after.find(({ pose }) => pose === 'land')?.bird ?? key.bird;
    const drawn = seen.filter(({ pose }) => pose !== '').slice(1);
    return {
      jump: apart(moving, key.bird),
      left: apart(end, key.bird),
      faintest: Math.min(...drawn.map((one) => one.seen)),
    };
  });
  expect(jump).toBeLessThan(Math.max(5, left / 4));
  expect(faintest).toBe(1);
});

test('stopped while the page still scrolls to a control, the page stops too', async ({ page }) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/people');
  await page.getByRole('row').nth(60).waitFor();
  await page.mouse.move(600, 700);
  const last = (await look(page))?.controls.findLast(({ id }) => id.startsWith('people.more.'))?.id ?? '';
  await trace(page);
  const taken = take(page, { do: 'point', control: last });
  await page.waitForFunction(() => window.scrollY > 100);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const { page: scrolled, speed, frames } = await afterKey(page);
  expect(frames).toBeGreaterThan(10);
  // It was under way when the key came. What one frame of that is, it may still go.
  expect(speed).toBeGreaterThan(0);
  expect(scrolled).toBeLessThanOrEqual(Math.max(2, speed));
  await tell(page, 'goOn');
  expect(await taken).toEqual({ ok: true });
});
