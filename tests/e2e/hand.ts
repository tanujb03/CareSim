import type { CopilotScreen } from '@caresim/contracts';
import type { Hand, Result, Step } from '@caresim/copilot/act';
import type { Page } from '@playwright/test';

/**
 * Gives the Copilot's hand in the page. The built app holds nothing for tests: until the panel is there (S4-03), this
 * finds the hand the way React keeps it, from any element upwards to its provider.
 */
async function handIn(page: Page) {
  // The page is drawn by the server first, and React takes it over a moment later.
  await page.waitForFunction(() => {
    const begin = document.querySelector('[data-control]') ?? document.querySelector('main');
    return begin !== null && Object.keys(begin).some((name) => name.startsWith('__reactFiber$'));
  });
  return page.evaluateHandle(async () => {
    type Fiber = { return: Fiber | null; child: Fiber | null; memoizedProps: Record<string, unknown> | null };
    const begin = document.querySelector('[data-control]') ?? document.querySelector('main');
    const key = Object.keys(begin ?? {}).find((name) => name.startsWith('__reactFiber$'));
    let fiber: Fiber | null = begin && key ? Reflect.get(begin, key) : null;
    while (fiber && !(fiber.memoizedProps && 'registry' in fiber.memoizedProps)) fiber = fiber.return;
    const ask = fiber?.child?.memoizedProps?.value;
    if (typeof ask !== 'function') throw new Error('The page has no HandProvider any more');
    return (await ask()) as Hand;
  });
}

export const take = async (page: Page, step: Step): Promise<Result> =>
  (await handIn(page)).evaluate((hand, one) => hand.take(one), step);
/** Pause, Continue and Stop, as the buttons of the panel will call them. */
export const tell = async (page: Page, what: 'start' | 'pause' | 'goOn' | 'stop' | 'rest'): Promise<void> =>
  (await handIn(page)).evaluate((hand, one) => hand[one](), what);
export const doing = async (page: Page) => (await handIn(page)).evaluate((hand) => hand.doing());
export const look = async (page: Page): Promise<CopilotScreen | undefined> =>
  (await handIn(page)).evaluate((hand) => hand.look());
export const setSpeed = async (page: Page, speed: Parameters<Hand['setSpeed']>[0]): Promise<void> =>
  (await handIn(page)).evaluate((hand, one) => hand.setSpeed(one), speed);

/** The control with these words, as a model would find it in what it was shown. */
export async function find(page: Page, kind: string, label: string | RegExp): Promise<string> {
  const { controls = [] } = (await look(page)) ?? {};
  const fits = controls.filter(
    (one) => one.kind === kind && (typeof label === 'string' ? one.label === label : label.test(one.label)),
  );
  const [only, other] = fits;
  if (!only || other) throw new Error(`${fits.length} controls "${label}" among: ${controls.map((c) => c.label)}`);
  return only.id;
}
