import { readdirSync, readFileSync } from 'node:fs';
import { costOf, PAGE_COST, pageAsLines } from '@caresim/ai';
import { CopilotScreen } from '@caresim/contracts';
import { AWAY, isOpen } from '@caresim/copilot/act';
import { devices, expect, type Page, test } from '@playwright/test';
import { find, look, setSpeed, take, tell } from './hand.ts';
import { copyScenario, menuOf, PAGES } from './pages.ts';
import { PASSWORD, signIn } from './people.ts';
import { openBatch, openReview } from './reviews.ts';

const OK = { ok: true };
const TABLET = 'The extra tablet';
const get = async (page: Page, path: string) => (await page.request.get(`/api/v1/${path}`)).json();

test('a scripted run makes a batch and moves a trainee into it, by the control list alone', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'anyManager');
  await page.goto('/centre/settings');
  await page.getByRole('button', { name: 'Save' }).waitFor();
  await setSpeed(page, 'just_do_it');
  const name = `Copilot class ${test.info().workerIndex}-${Date.now() % 100_000}`;

  // What a model would say, one step after the other. Each control is found by its words in what the Copilot is shown.
  expect(await take(page, { do: 'open', page: '/centre/batches' })).toEqual(OK);
  expect(await take(page, { do: 'click', control: await find(page, 'button', 'New batch') })).toEqual(OK);
  expect(await take(page, { do: 'type', control: 'batches.name', text: name })).toEqual(OK);
  const { controls = [] } = (await look(page)) ?? {};
  const trainer = controls.find(({ id }) => id.startsWith('batches.trainer.'))?.id ?? '';
  expect(await take(page, { do: 'choose', control: trainer, value: 'on' })).toEqual(OK);
  expect(await take(page, { do: 'click', control: await find(page, 'button', 'Save') })).toEqual(OK);
  const { items: batches } = await get(page, 'batches?limit=100');
  const made = batches.find((batch: { name: string }) => batch.name === name);
  expect(made).toMatchObject({ memberCount: 0, trainers: [{}] });

  expect(await take(page, { do: 'open', page: '/centre/people' })).toEqual(OK);
  expect(await take(page, { do: 'type', control: 'people.search', text: 'Prakash Dalvi' })).toEqual(OK);
  const more = (await look(page))?.controls.find(({ id }) => id.startsWith('people.more.'))?.id ?? '';
  expect(await take(page, { do: 'click', control: more })).toEqual(OK);
  const { id: move } = (await look(page))?.controls.find(({ id }) => id.startsWith('people.openMove.')) ?? { id: '' };
  expect(await take(page, { do: 'click', control: move })).toEqual(OK);
  expect(await take(page, { do: 'choose', control: 'people.to', value: name })).toEqual(OK);
  const go = (await look(page))?.controls.find(({ id }) => id.startsWith('people.move.'))?.id ?? '';
  expect(await take(page, { do: 'click', control: go })).toEqual(OK);
  const { members } = await get(page, `batches/${made.id}`);
  expect(members).toMatchObject([{ name: 'Prakash Dalvi' }]);
});

test('it picks a day, a choice of several and a switch, and says what it cannot do', async ({ page }) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/activity');
  await page.getByRole('button', { name: /^From/ }).waitFor();
  await setSpeed(page, 'just_do_it');
  const state = async (id: string) => (await look(page))?.controls.find((one) => one.id === id)?.state;
  expect(await take(page, { do: 'choose', control: 'activity.from', value: '2026-03-04' })).toEqual(OK);
  expect(await state('activity.from')).toEqual({ value: '2026-03-04', disabled: false });
  expect(await take(page, { do: 'choose', control: 'activity.from', value: '2026-05-31' })).toEqual(OK);
  expect(await state('activity.from')).toMatchObject({ value: '2026-05-31' });
  // Before the first day that can be chosen. The calendar does not stay open.
  const early = await take(page, { do: 'choose', control: 'activity.from', value: '2025-12-31' });
  expect(early).toEqual({ ok: false, why: 'disabled', says: 'That day has passed' });
  await expect(page.getByRole('grid', { name: /2025/ })).toHaveCount(0);
  const no = async (step: Parameters<typeof take>[1], why: string) =>
    expect(await take(page, step), JSON.stringify(step)).toMatchObject({ ok: false, why });
  await no({ do: 'choose', control: 'activity.from', value: 'Friday' }, 'no_such_choice');
  await no({ do: 'choose', control: 'activity.who', value: 'Nobody at all' }, 'no_such_choice');
  await no({ do: 'type', control: 'activity.who', text: 'x' }, 'cannot_do_that');
  await no({ do: 'choose', control: 'nav.people', value: 'on' }, 'cannot_do_that');
  await no({ do: 'click', control: 'made.up' }, 'not_on_page');
  await no({ do: 'click', control: 'signIn.open' }, 'closed');
  for (const path of ['/sign-in', '/me/security', '//example.org', 'https://example.org', '/dev/room', '/me?x=1', ''])
    await no({ do: 'open', page: path }, 'no_such_page');

  expect(await take(page, { do: 'open', page: '/me' })).toEqual(OK);
  expect(await take(page, { do: 'click', control: 'me.openTheme' })).toEqual(OK);
  const { text = '' } = (await look(page)) ?? {};
  expect(text).toContain('Evening');
  expect(await take(page, { do: 'choose', control: 'me.theme', value: 'Evening' })).toEqual(OK);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'evening');
  expect(await state('me.theme')).toEqual({ value: 'Evening', disabled: false });
  const sound = (await state('me.sound'))?.value === 'on' ? 'off' : 'on';
  // The second time it is so already, and is not pressed again.
  for (let n = 0; n < 2; n++) expect(await take(page, { do: 'choose', control: 'me.sound', value: sound })).toEqual(OK);
  expect(await state('me.sound')).toMatchObject({ value: sound });
});

/** Every name in the demo centres, word by word, and what else belongs to a person or to a centre. */
function privateIn(): RegExp[] {
  const folder = new URL('../../content/demo/', import.meta.url);
  type Demo = Record<'staff' | 'trainees' | 'batches', { name: string }[]> & { centre: { name: string; code: string } };
  const files = readdirSync(folder).map((file) => JSON.parse(readFileSync(new URL(file, folder), 'utf8')));
  // The prepared visits name nobody: they stand beside the two centres.
  const all: Demo[] = files.filter((file) => 'centre' in file);
  expect(all).toHaveLength(2);
  // Those that start-api.mjs adds. "Manager 3", "Writer 3" and their like are no names.
  const added = readFileSync(new URL('../start-api.mjs', import.meta.url), 'utf8');
  const more = [...added.matchAll(/\['?(?:[\w@.]+', ')?([A-Z][a-z]+ [A-Z][a-z]+)', \[/g)].map(([, name]) => name ?? '');
  expect(more.length).toBeGreaterThan(15);
  const names = [...all.flatMap(({ staff, trainees }) => [...staff, ...trainees].map(({ name }) => name)), ...more];
  const words = new Set([...names, 'आशा पवार'].flatMap((name) => name.split(' ')));
  // People are called More, but "More" is also the head of a column. So those names are looked for as a whole.
  words.delete('More');
  const whole = all.flatMap(({ centre, batches }) => [centre.name, centre.code, ...batches.map(({ name }) => name)]);
  whole.push(...names.filter((name) => name.endsWith(' More')));
  return [
    ...[...words, ...whole].map((word) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu')),
    /[0-9a-f]{8}-[0-9a-f]{4}/,
    /@/,
    /\b[A-Z]{3,12}-\d{4}\b/,
  ];
}
const PRIVATE = privateIn();
/**
 * The titles of the scenarios may leave: Mr. Joshi is made up (SDD 18). Somebody in the second demo centre is called Joshi
 * too, so the titles are taken out as a whole, and his name anywhere else is still found.
 */
const TITLES = ['bath', 'tablet', 'floor'].map((name): string => {
  const file = new URL(`../../content/scenarios/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8')).content.text.en.title;
});

for (const [path, states] of Object.entries(PAGES))
  for (const [state, open] of Object.entries(states))
    test(`${path}, ${state}: no name, ID or address would leave for an AI service`, async ({ page }) => {
      await open(page);
      const seen = await look(page);
      const at = new URL(page.url()).pathname;
      if (!isOpen(at)) return expect(seen).toBeUndefined();
      expect(CopilotScreen.safeParse(seen).error).toBeUndefined();
      const sent = TITLES.reduce((text, title) => text.replaceAll(title, ''), JSON.stringify(seen));
      expect(PRIVATE.filter((one) => one.test(sent)).map(String)).toEqual([]);
      // It did look: a page without a word would hold no name either.
      expect(seen?.text.length).toBeGreaterThan(10);
      // What a model gets of it fits into one call, and nothing had to be cut off at its end.
      const lines = seen ? pageAsLines(seen) : '';
      expect(costOf(lines)).toBeLessThanOrEqual(PAGE_COST);
      expect(lines).not.toContain('(The page goes on.)');
    });

/** What the Copilot is given of the page: its text, and the words and values of every control. */
async function given(page: Page) {
  const { text = '', controls = [] } = (await look(page)) ?? {};
  return `${text}\n${JSON.stringify(controls)}`;
}

test('INV-01: a finding on Check that names a secret never leaves for the Copilot', async ({ page }) => {
  await copyScenario(page, 'A secret without words', 'writer', TABLET);
  const secret = 'Meera already gave her mother one sleeping tablet an hour ago.';
  await page.getByRole('button', { name: secret }).click();
  await page.getByLabel('Words that give it away, English').fill('');
  await page.getByRole('link', { name: 'Check', exact: true }).click();
  await page.getByText('A secret has no words that give it away').first().waitFor();
  await expect(page.getByRole('main')).toContainText(secret);
  // Words such as "Meera" and "her" are covered as names in any case. The others would leave.
  const seen = await given(page);
  expect(seen).toContain('Send for review');
  for (const words of ['an hour ago', 'sleeping', 'A secret has no words']) expect(seen).not.toContain(words);
});

test('INV-01: an author’s own name for what a trainee does never leaves Goals for the Copilot', async ({ page }) => {
  const own = 'Spoke to her mother';
  await copyScenario(page, 'A goal of our own', 'writer', TABLET);
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  const goals = page.getByRole('list', { name: 'Goals of this scenario' }).getByRole('button');
  await goals.nth(4).click();
  await page.getByRole('checkbox', { name: own }).waitFor();
  // Its words are names in the scenario, so they would leave as "[name 6] [name 1]". Not even that line is there.
  const heading = 'A trainee shows this when they…';
  const draft = await given(page);
  expect(draft).toContain(`${heading}\ngreet`);
  expect(draft).not.toContain('showsOwn');

  // In a live version they are lines, not boxes.
  await page.goto('/scenarios');
  await page.getByRole('link', { name: `Open ${TABLET}` }).click();
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  await goals.nth(4).click();
  await page.getByRole('listitem').filter({ hasText: own }).waitFor();
  expect(await given(page)).toContain(`${heading}\nJudged by`);
});

test('INV-01: the words of a goal, which may name a secret, never leave a review or a batch for the Copilot', async ({
  page,
}) => {
  const goal = 'Finds out why he refuses';
  const isKept = async () => {
    await expect(page.locator('body')).toContainText(goal);
    const seen = await given(page);
    expect(seen).toContain('(private)');
    expect(seen).not.toContain(goal);
  };
  await openReview(page);
  await isKept();
  await page.getByRole('button', { name: `Change the result of “${goal}”` }).click();
  await page.getByRole('dialog', { name: goal }).waitFor();
  expect(await given(page)).not.toContain(goal);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Mark as reviewed' }).click();
  await page.getByRole('checkbox', { name: goal }).waitFor();
  await isKept();

  await openBatch(page, 'trainer');
  await isKept();
  await page.getByRole('button', { name: `Whose visits: ${goal}` }).click();
  await page.getByRole('heading', { name: goal }).waitFor();
  await isKept();
});

/** What a hand that takes critical controls for ordinary ones would press, on three pages. */
const CRITICAL = {
  'batches.archive': async (page: Page) => {
    await page.goto('/centre/batches');
    await page.getByRole('row', { name: /^South class/ }).click();
    await page.getByRole('button', { name: 'Archive South class' }).click();
  },
  'people.remove': (page: Page) => menuOf(page, 'Prakash Dalvi', 'Remove'),
  'invite.send': async (page: Page) => {
    await page.goto('/centre/people/invite');
    await page.getByLabel('Batch', { exact: true }).selectOption('Weekend class');
    await page.getByLabel('Names, one on each line').fill('Vimal Pote');
  },
};
for (const [name, open] of Object.entries(CRITICAL))
  test(`INV-10 with the first lock taken out the server still refuses ${name} to the Copilot`, async ({ page }) => {
    // The built app, without the two places in the browser that refuse: the hand, and the question whether a click is real.
    const taken = { hand: 0, click: 0 };
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace(/throw new [\w$]+\("critical"\)/g, () => `void ${++taken.hand}`)
        .replace(/[\w$]+\.isTrusted&&"click"===/g, () => `${++taken.click}&&"click"===`);
      await route.fulfill({ response, body });
    });
    const sent: { path: string; acting: string | undefined; status: number; code: unknown }[] = [];
    page.on('response', async (response) => {
      const request = response.request();
      if (request.method() === 'GET' || !request.url().includes('/api/v1/')) return;
      const { code } = await response.json().catch(() => ({}));
      const acting = request.headers()['x-acting'];
      sent.push({ path: new URL(request.url()).pathname, acting, status: response.status(), code });
    });
    await signIn(page, 'anyManager');
    await open(page);
    await setSpeed(page, 'just_do_it');
    const isIt = ({ id }: { id: string }) => id === name || id.startsWith(`${name}.`);
    await expect.poll(async () => (await look(page))?.controls.some(isIt)).toBe(true);
    const control = (await look(page))?.controls.find(isIt)?.id ?? '';
    sent.length = 0;
    await take(page, { do: 'click', control });
    await expect.poll(() => sent.length).toBeGreaterThan(0);
    expect(taken.hand).toBeGreaterThan(1);
    expect(taken.click).toBeGreaterThan(0);
    // It got as far as the question for a code, and no further.
    expect(sent).toEqual([
      { path: '/api/v1/confirmations', acting: 'copilot', status: 403, code: 'COPILOT_FORBIDDEN' },
    ]);
  });

test('every built page is on the Copilot’s map, or it is away there', () => {
  const pages = Object.keys(PAGES);
  for (const page of pages)
    expect(isOpen(page.replace('[id]', '7').replace('[n]', '1')), page).toBe(!AWAY.some((away) => away === page));
  for (const away of AWAY) expect(pages).toContain(away);
});

/** What the sparrow covers, and what is written on the control it points at, all measured on the page as it is drawn. */
const landing = (page: Page) =>
  page.evaluate(() => {
    const bird = document.querySelector('.sparrow-page .sparrow')?.getBoundingClientRect();
    const control = document.querySelector<HTMLElement>('[data-copilot]');
    if (!bird || !control) throw new Error('No sparrow, or no control with a ring');
    const whole = control.closest('label') ?? control;
    const names = 'labels' in control && control.labels instanceof NodeList ? [...control.labels] : [];
    const legend = control.closest('fieldset')?.querySelector('legend');
    const lines = [whole, ...names, ...(legend ? [legend] : [])].flatMap((element) => {
      const range = document.createRange();
      range.selectNodeContents(element as Node);
      return [...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1);
    });
    // Its body, from the pictures: 34 px to the left of its feet, 38 to the right, and 67 up.
    const isTurned = document.querySelector('.sparrow-page .sparrow--right') !== null;
    const [before, behind] = isTurned ? [38, 34] : [34, 38];
    const body = { left: bird.left - before, right: bird.left + behind, top: bird.top - 67, bottom: bird.top };
    const box = whole.getBoundingClientRect();
    return {
      covers: lines.filter(
        (line) =>
          line.left < body.right - 1 &&
          line.right > body.left + 1 &&
          line.top < body.bottom - 1 &&
          line.bottom > body.top + 1,
      ).length,
      isWhole: body.top >= -1 && body.left >= -1 && body.right <= innerWidth + 1 && body.bottom <= innerHeight + 1,
      /** On the top edge, on its name above, or beside it at the very top of a page. */
      stands:
        Math.abs(bird.top - box.top) < 1.5
          ? 'on it'
          : lines.some((line) => Math.abs(bird.top - line.top) < 1.5)
            ? 'on its name'
            : Math.abs(bird.top - Math.max(box.bottom, 67)) < 1.5
              ? 'beside it'
              : `lost at ${bird.left} ${bird.top}, for ${JSON.stringify(box)}`,
    };
  });

/** Pages with controls of every kind, for somebody who may see them. */
const PLACES = [
  ['/centre/batches', 'anyManager'],
  ['/centre/people', 'anyManager'],
  ['/centre/people/invite', 'anyManager'],
  ['/centre/settings', 'anyManager'],
  ['/centre/activity', 'anyManager'],
  ['/me', 'anyManager'],
  ['/me', 'trainee'],
] as const;
type Screen = readonly [string, Record<string, unknown>];
const SCREENS = [
  ['a laptop', { viewport: { width: 1280, height: 800 } }],
  ['a laptop at 200% zoom', { viewport: { width: 640, height: 400 } }],
  ['a phone', { ...devices['Pixel 7'] }],
  ['a phone at 200% zoom', { ...devices['Pixel 7'], viewport: { width: 206, height: 420 } }],
] as const;

for (const [screen, { defaultBrowserType: _, ...use }] of SCREENS as readonly Screen[])
  test.describe(() => {
    test.use(use);
    test(`the sparrow lands on controls of every kind on ${screen}, and covers none of their words`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      // Still, so that many landings take little time. The flight itself is looked at below.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const kinds = new Map<string, number>();
      const wrong: string[] = [];
      for (const [path, who] of PLACES) {
        await page.context().clearCookies();
        await signIn(page, who);
        await page.goto(path);
        await page.locator('main [data-control]').first().waitFor();
        await expect.poll(async () => (await look(page))?.controls.length).toBeGreaterThan(3);
        const { controls = [] } = (await look(page)) ?? {};
        // At most three of a sort on each page, such as rows.
        const sorts = new Map<string, number>();
        for (const { id, kind, state } of controls) {
          const sort = id.replace(/\.(id-\d+|[a-z]{2}(-Latn)?)$/, '');
          sorts.set(sort, (sorts.get(sort) ?? 0) + 1);
          if ((sorts.get(sort) ?? 0) > 2 || state.disabled) continue;
          expect(await take(page, { do: 'point', control: id }), id).toEqual(OK);
          const { covers, isWhole, stands } = await landing(page);
          if (covers || !isWhole || stands.startsWith('lost'))
            wrong.push(`${path} ${id} (${kind}): covers ${covers}, whole ${isWhole}, ${stands}`);
          kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        }
      }
      expect(wrong).toEqual([]);
      expect([...kinds.keys()].sort()).toEqual(
        expect.arrayContaining(['button', 'choice', 'date', 'link', 'list_item', 'switch', 'text']),
      );
      expect([...kinds.values()].reduce((sum, n) => sum + n)).toBeGreaterThan(20);
    });
  });

type Watched = { seen: { pose: string; at: number; x: number; y: number; thread: boolean }[]; clicked: number };

test('it flies in a curve for 0.6 seconds with a thread behind it, lands, looks round, and only then taps', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  await page.getByRole('button', { name: 'New batch' }).waitFor();
  await setSpeed(page, 'show_me');
  await page.evaluate(() => {
    const seen: Watched['seen'] = [];
    Object.assign(window, { seen });
    const watch = (at: number) => {
      const bird = document.querySelector('.sparrow-page .sparrow');
      const { left, top } = bird?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const thread = document.querySelector('.sparrow-page .sparrow-trail') !== null;
      if (bird) seen.push({ pose: /sparrow--(\w+)/.exec(bird.className)?.[1] ?? '', at, x: left, y: top, thread });
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    document.addEventListener('click', () => Object.assign(window, { clicked: performance.now() }), { once: true });
  });
  expect(await take(page, { do: 'click', control: 'batches.new' })).toEqual(OK);
  const { seen, clicked } = await page.evaluate(() => {
    const { seen, clicked } = window as unknown as Watched;
    return { seen, clicked };
  });
  const first = (pose: string) => seen.find((one) => one.pose === pose)?.at ?? Number.NaN;
  const flight = seen.filter(({ pose }) => pose === 'fly');
  expect(first('land') - first('fly')).toBeGreaterThan(550);
  expect(first('land') - first('fly')).toBeLessThan(750);
  expect(first('tap') - first('land')).toBeGreaterThan(150);
  expect(clicked - first('tap')).toBeGreaterThan(300);
  expect(flight.every(({ thread }) => thread)).toBe(true);
  // A curve: in the middle it is above the straight line between both ends.
  const [from, to] = [flight[0], flight.at(-1)];
  const middle = flight[Math.floor(flight.length / 4)];
  if (!from || !to || !middle) throw new Error('It did not fly');
  const straight = from.y + ((to.y - from.y) * (middle.x - from.x)) / (to.x - from.x);
  expect(middle.y).toBeLessThan(straight - 3);
});

test('with reduced motion it does not fly: it is there, and still taps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  await page.getByRole('button', { name: 'New batch' }).waitFor();
  await page.evaluate(() => {
    const poses = new Set<string>();
    Object.assign(window, { poses });
    new MutationObserver(() => {
      const name = document.querySelector('.sparrow-page .sparrow')?.className;
      if (name) poses.add(/sparrow--(fly|land|tap|look)/.exec(name)?.[1] ?? name);
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  expect(await take(page, { do: 'click', control: 'batches.new' })).toEqual(OK);
  const poses = await page.evaluate(() => [...(window as unknown as { poses: Set<string> }).poses]);
  expect(poses.sort()).toEqual(['land', 'tap']);
});

/** Words of the question, or of the page, that the sparrow or its note lies on. */
const coveredWords = (page: Page) =>
  page.evaluate(() => {
    const bird = document.querySelector('.sparrow-page .sparrow')?.getBoundingClientRect();
    const note = document.querySelector('.sparrow-note')?.getBoundingClientRect();
    const root = document.querySelector('[role=dialog]') ?? document.querySelector('main');
    if (!bird || !note || !root) throw new Error('Nothing to look at');
    const isTurned = document.querySelector('.sparrow-page .sparrow--right') !== null;
    const [before, behind] = isTurned ? [38, 34] : [34, 38];
    const boxes = [note, { left: bird.left - before, right: bird.left + behind, top: bird.top - 67, bottom: bird.top }];
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const covered: string[] = [];
    while (texts.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const line of range.getClientRects())
        for (const box of boxes)
          if (
            line.width > 1 &&
            line.left < box.right - 1 &&
            line.right > box.left + 1 &&
            line.top < box.bottom - 1 &&
            line.bottom > box.top + 1
          )
            covered.push(texts.currentNode.textContent ?? '');
    }
    for (const field of root.querySelectorAll('input, select, textarea')) {
      const { left, right, top, bottom } = field.getBoundingClientRect();
      for (const box of boxes)
        if (left < box.right - 1 && right > box.left + 1 && top < box.bottom - 1 && bottom > box.top + 1)
          covered.push(`the field ${field.getAttribute('data-control')}`);
    }
    return covered;
  });

/** Asks for a critical act up to its last button, which only a person may press. */
const QUESTIONS: Record<string, { button: RegExp; open: (page: Page) => Promise<void> }> = {
  'people.setRoles': {
    button: /^Change what Tara does|^Save|^Change/,
    open: (page) => state(page, '/centre/people', 'asking what somebody should do'),
  },
  'people.remove': {
    button: /^Remove/,
    open: (page) => state(page, '/centre/people', 'asking whether to remove a trainer'),
  },
  'batches.archive': {
    button: /^Archive/,
    open: (page) => state(page, '/centre/batches', 'asking whether to archive one'),
  },
  'people.invite': {
    button: /^Invite/,
    open: async (page) => {
      await state(page, '/centre/people/invite', 'as it opens');
      await page.getByLabel('Names, one on each line').fill('Rohit More');
    },
  },
  'versions.decide': {
    button: /^Approve version 1$/,
    open: (page) => state(page, '/reviews/[id]/[n]', 'ready to approve'),
  },
  'versions.publish': {
    button: /^Publish version 1$/,
    open: (page) => state(page, '/scenarios/[id]/versions/[n]', 'ready to publish'),
  },
  'versions.suspend': { button: /^Pause it$/, open: (page) => state(page, '/scenarios', 'pausing one') },
};
const state = async (page: Page, path: string, name: string) => PAGES[path]?.[name]?.(page);

/** Whether the note lies on the button that it is about. */
const onButton = (page: Page) =>
  page.evaluate(() => {
    const [note, button] = ['.sparrow-note', '[data-copilot=press]'].map((one) =>
      document.querySelector(one)?.getBoundingClientRect(),
    );
    if (!note || !button) throw new Error('Nothing to look at');
    return note.left < button.right && button.left < note.right && note.top < button.bottom && button.top < note.bottom;
  });

/** Which control the note stands nearest to, and whether the sparrow has its beak or its tail towards the button. */
const meaning = (page: Page) =>
  page.evaluate(() => {
    const note = document.querySelector('.sparrow-note')?.getBoundingClientRect();
    const bird = document.querySelector('.sparrow-page .sparrow');
    const button = document.querySelector('[data-copilot=press]');
    const root = document.querySelector('[role=dialog]') ?? document.querySelector('main');
    if (!note || !bird || !button || !root) throw new Error('Nothing to look at');
    const apart = (element: Element) => {
      const box = element.getBoundingClientRect();
      const x = Math.max(box.left - note.right, note.left - box.right, 0);
      const y = Math.max(box.top - note.bottom, note.top - box.bottom, 0);
      return Math.hypot(x, y);
    };
    const others = [...root.querySelectorAll('[data-control]')].filter((one) => one !== button);
    const nearest = Math.min(...others.map(apart));
    const { left, right } = button.getBoundingClientRect();
    const x = bird.getBoundingClientRect().left;
    const isTurned = bird.classList.contains('sparrow--right');
    const isAway = (x < left && !isTurned) || (x > right && isTurned);
    // Where it cannot stand nearest, it has to show the button's own words.
    const about = document.querySelector('.sparrow-note.is-naming .sparrow-note-about');
    const isNamed = (about?.getBoundingClientRect().height ?? 0) > 10 && about?.textContent !== '. ';
    const isNear = isNamed || apart(button) <= nearest;
    return { near: isNear ? 'the critical one' : 'another one', looks: isAway ? 'away' : 'at it' };
  });

for (const [screen, { defaultBrowserType: _, ...use }] of SCREENS as readonly Screen[])
  test.describe(() => {
    test.use(use);
    for (const [route, { button, open }] of Object.entries(QUESTIONS))
      test(`INV-10 the hand refuses ${route} on ${screen}, and asks the person to press`, async ({ page }) => {
        await open(page);
        const asked: string[] = [];
        page.on('request', (request) => request.method() !== 'GET' && asked.push(request.url()));
        const { controls = [] } = (await look(page)) ?? {};
        const [critical, other] = controls.filter(({ risk }) => risk === 'critical');
        if (!critical || other) throw new Error('One critical control was expected');
        expect(critical.label).toMatch(button);
        for (const step of [
          { do: 'click', control: critical.id },
          { do: 'type', control: critical.id, text: 'x' },
          { do: 'choose', control: critical.id, value: 'on' },
          { do: 'point', control: critical.id },
        ] as const)
          expect(await take(page, step)).toEqual({ ok: false, why: 'critical' });
        // A question that fills the whole window leaves no room for the sparrow. Its words stay, and never on the button.
        if (screen === 'a phone at 200% zoom' && (await page.locator('.sparrow-page .sparrow').count()) === 0) {
          await expect(page.getByText('Please press this yourself')).toBeInViewport({ ratio: 1 });
          await expect(page.locator('[data-copilot=press]')).toHaveAttribute('data-risk', 'critical');
          expect(await onButton(page)).toBe(false);
          await page.screenshot({ path: `test-results/press-${route}-no-room.png` });
          return expect(asked).toEqual([]);
        }
        await expect(page.locator('.sparrow-page .sparrow')).toHaveClass(/sparrow--look/);
        await expect(page.getByText('Please press this yourself')).toBeVisible();
        const ring = page.locator('[data-copilot=press]');
        await expect(ring).toHaveAttribute('data-risk', 'critical');
        await expect(ring).not.toBeFocused();
        expect(await landing(page)).toMatchObject({ covers: 0, isWhole: true });
        expect(await meaning(page)).toEqual({ near: 'the critical one', looks: 'at it' });
        // Whoever is to press must be able to read the whole question first.
        expect(await coveredWords(page)).toEqual([]);
        await page.screenshot({ path: `test-results/press-${route}-${screen.replace(/\W+/g, '-')}.png` });
        expect(asked).toEqual([]);
      });
  });

test('INV-10 the person presses what the sparrow looks at, and then it flies home', async ({ page }) => {
  await QUESTIONS['people.invite']?.open(page);
  expect(await take(page, { do: 'click', control: 'invite.send' })).toEqual({ ok: false, why: 'critical' });
  await page.getByRole('button', { name: 'Invite 1 trainee' }).click();
  await page.waitForURL('**/invite/cards');
  await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(0);
  await expect(page.getByText('Please press this yourself')).toHaveCount(0);
});

test('when somebody else signs in on the same page, nothing of the person before comes back', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, 'signedOutManager');
  await page.goto('/centre/people');
  await expect.poll(async () => (await look(page))?.controls.length).toBeGreaterThan(20);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await setSpeed(page, 'show_me');
  // Under way while the person leaves.
  const taken = take(page, { do: 'type', control: 'people.search', text: 'a long text that is never finished' });
  await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(1);
  // Moving the mouse stops it. Only then is a press an ordinary one.
  await page.mouse.move(500, 300);
  await page.mouse.move(540, 340);
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/sign-in');
  expect(await taken).toMatchObject({ ok: false });
  await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(0);

  await page.getByLabel('Your ID').fill('ila@example.org');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open the door' }).click();
  await page.waitForURL('**/centre/people');
  await page.getByRole('button', { name: 'More for Tara Mane' }).waitFor();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  // A mark that was given out before stands for nothing now.
  await setSpeed(page, 'just_do_it');
  expect(await take(page, { do: 'wait' })).toEqual({ ok: false, why: 'stopped' });
  await tell(page, 'start');
  expect(await take(page, { do: 'type', control: 'people.search', text: '[name 1] [name 9]' })).toEqual(OK);
  await expect(page.getByLabel('Search people')).toHaveValue('[name 1] [name 9]');
  expect(await take(page, { do: 'type', control: 'people.search', text: '' })).toEqual(OK);
  const { text = '' } = (await look(page)) ?? {};
  expect(text).toContain('[name 1]');
});

for (const [what, delay, codes] of [
  ['that was meant for something else', 250, 0],
  ['of a person who has seen it', 1500, 1],
] as const)
  test(`INV-10 a press ${what}, ${delay} ms after the page moved, counts ${codes} times`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await QUESTIONS['people.invite']?.open(page);
    const asked: string[] = [];
    // Nobody is really invited here.
    await page.route('**/api/v1/confirmations', (route) => {
      asked.push('code');
      return route.abort();
    });
    const box = await page.getByRole('button', { name: 'Invite 1 trainee' }).boundingBox();
    if (!box) throw new Error('No button');
    await page.mouse.move(box.x + 20, box.y + 10);
    const taken = take(page, { do: 'click', control: 'invite.send' });
    await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(1);
    await page.waitForTimeout(delay);
    await page.mouse.down();
    await page.mouse.up();
    expect(await taken).toEqual({ ok: false, why: 'critical' });
    await page.waitForTimeout(300);
    expect(asked).toHaveLength(codes);
  });

test('two managers changed the same: what neither page nor API has as a name is kept back', async ({ page }) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  await page.getByRole('row', { name: /^East class/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Dadar evening group');
  // Somebody else was first: only the answers are made up.
  await page.route('**/api/v1/batches/*', async (route) => {
    if (route.request().method() === 'PATCH')
      return route.fulfill({ status: 409, json: { code: 'EDIT_CONFLICT', message: '', retry: 'no', requestId: 'x' } });
    const { json } = { json: await (await route.fetch()).json() };
    return route.fulfill({ json: { ...json, rev: json.rev + 1, name: 'East class, Thane' } });
  });
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('radio', { name: 'Theirs: East class, Thane' }).check();
  await expect(page.getByText('Yours: Dadar evening group')).toBeVisible();
  const sent = JSON.stringify(await look(page));
  expect(sent).toContain('batches.settle.name');
  for (const name of ['Dadar', 'Thane', 'East']) expect(sent).not.toContain(name);
});

test('scrolled out of view, the sparrow and its words go with the button, and come back with it', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await QUESTIONS['people.invite']?.open(page);
  expect(await take(page, { do: 'click', control: 'invite.send' })).toEqual({ ok: false, why: 'critical' });
  const note = page.getByText('Please press this yourself');
  await expect(note).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(note).toHaveCount(0);
  await expect(page.locator('.sparrow-page .sparrow')).toHaveCount(0);
  await page.getByRole('button', { name: 'Invite 1 trainee' }).scrollIntoViewIfNeeded();
  await expect(note).toBeVisible();
  // By keyboard the button wears the person's own ring as well.
  const button = page.locator('[data-copilot=press]');
  const before = await button.evaluate((element) => getComputedStyle(element).outlineColor);
  await page.getByLabel('Names, one on each line').focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  expect(await button.evaluate((element) => getComputedStyle(element).outlineColor)).not.toBe(before);
});
