// @vitest-environment happy-dom
import { ROUTES } from '@caresim/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createCover } from './cover.ts';
import { createHand, type Hand, type Result, type Step } from './hand.ts';
import { CONTROLS as COMMON, type ControlName, control, type NamedControl } from './list.ts';
import { createPrivateWords } from './private-words.ts';
import { createRegistry } from './registry.ts';
import { STUDIO } from './studio.ts';

// The hand with a page made here. What needs a real layout is tested in a browser: tests/e2e/copilot.spec.ts.

/** Critical acts whose page is not built yet. Whoever builds one takes it out here, and its button is then tested below. */
const WITHOUT_PAGE = [
  ...['me.giveConsent', 'me.withdrawConsent', 'me.share', 'me.export', 'me.delete'],
  ...['centres.create', 'centres.managerLink', 'grants.create', 'export.records'],
  ...['versions.decide', 'versions.publish'],
  ...['attempts.finish', 'attempts.abandon', 'attempts.share', 'attempts.delete'],
  ...['review.override', 'review.complete', 'review.completeGroup'],
];

const CONTROLS = { ...COMMON, ...STUDIO };
const all = Object.entries(CONTROLS) as [keyof typeof CONTROLS, NamedControl][];
const critical = all.filter(([, { risk }]) => risk === 'critical').map(([name]) => name);

beforeEach(() => {
  vi.useFakeTimers();
  // happy-dom draws nothing. Every element is one box in the middle of the page, and lies on top of the others.
  const box = new DOMRect(400, 300, 200, 40);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(box);
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([box] as unknown as DOMRectList);
  Object.assign(document, { getAnimations: () => [], elementFromPoint: () => document.querySelector('[data-top]') });
  Object.assign(Range.prototype, { getClientRects: () => [] });
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** One step, without the waiting. */
async function take(hand: Hand, step: Step): Promise<Result> {
  let result: Result | undefined;
  void hand.take(step).then((end) => {
    result = end;
  });
  while (!result) await vi.advanceTimersByTimeAsync(50);
  return result;
}

const EVENTS = [
  'pointerover',
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'keydown',
  'input',
  'change',
];

/** One control on a page, and what it hears. */
function put(id: string, tag = 'button', risk = CONTROLS[id as ControlName]?.risk ?? 'safe') {
  const registry = createRegistry();
  const element = document.createElement(tag);
  element.dataset.control = id;
  element.dataset.risk = risk;
  element.dataset.top = '';
  document.body.append(element);
  registry.register({ id, risk, label: 'Invite 2 trainees', kind: 'button' });
  const heard: string[] = [];
  for (const type of EVENTS) element.addEventListener(type, () => heard.push(type));
  const cover = createCover(createPrivateWords());
  const hand = createHand({ registry, cover, calls: () => ({ open: 0, made: 0 }), go: () => {} });
  return { hand, element, heard, registry };
}

test('INV-10 every critical act has a control here, or stands in the list of those without a page', () => {
  const routes = Object.values(ROUTES).flatMap(({ id, critical: is }) => (is ? [id as string] : []));
  const here = critical.map((name) => (CONTROLS[name] satisfies NamedControl as NamedControl).route as string);
  expect([...here, ...WITHOUT_PAGE].sort()).toEqual(routes.sort());
});

for (const name of critical)
  test(`INV-10 the hand refuses "${name}", whatever it is asked to do with it`, async () => {
    const item = `${name}.0193f2a0-1111`;
    for (const id of [name, item]) {
      const { hand, element, heard } = put(id, 'button', 'critical');
      const steps: Step[] = [
        { do: 'click', control: id },
        { do: 'type', control: id, text: 'x' },
        { do: 'choose', control: id, value: 'on' },
        { do: 'point', control: id },
      ];
      for (const speed of ['just_do_it', 'show_me'] as const) {
        hand.setSpeed(speed);
        for (const step of speed === 'show_me' ? steps.slice(0, 1) : steps) {
          expect(await take(hand, step)).toEqual({ ok: false, why: 'critical' });
          expect(hand.doing()).toBe('waiting');
          expect(hand.flight.now()?.pose).toBe('look');
          expect(element.dataset.copilot).toBe('press');
          // Enter or Space, pressed for another reason, must not land on it.
          expect(document.activeElement).not.toBe(element);
        }
      }
      expect(heard).toEqual([]);
      hand.stop();
      expect(element.dataset.copilot).toBeUndefined();
      element.remove();
    }
  }, 20_000);

test('INV-10 one sign of danger is enough: the list, the mark on the page, or what was registered', async () => {
  const marked = put('batches.new', 'button', 'critical');
  expect(await take(marked.hand, { do: 'click', control: 'batches.new' })).toMatchObject({ why: 'critical' });
  marked.element.dataset.risk = 'safe';
  expect(await take(marked.hand, { do: 'click', control: 'batches.new' })).toMatchObject({ why: 'critical' });
  expect(marked.heard).toEqual([]);
  marked.element.remove();
  // Not on the page at all: refused all the same, and there is nothing to land on.
  const { hand } = put('batches.new');
  expect(await take(hand, { do: 'click', control: 'people.remove.7' })).toMatchObject({ why: 'critical' });
});

test('a control that becomes critical while the sparrow is on its way is not pressed', async () => {
  const { hand, element, heard } = put('batches.new');
  const taken = take(hand, { do: 'click', control: 'batches.new' });
  setTimeout(() => {
    element.dataset.risk = 'critical';
  }, 100);
  expect(await taken).toMatchObject({ ok: false, why: 'critical' });
  expect(heard).toEqual([]);
});

test('a second step does not begin while the first is on its way', async () => {
  const { hand } = put('batches.new');
  const first = take(hand, { do: 'click', control: 'batches.new' });
  await expect(hand.take({ do: 'wait' })).rejects.toThrow('One step at a time');
  expect(await first).toEqual({ ok: true });
  expect(await take(hand, { do: 'wait' })).toEqual({ ok: true });
});

test('a press is heard in the order of a real one, and the control wears the ring', async () => {
  const { hand, element, heard } = put('batches.new');
  hand.setSpeed('just_do_it');
  expect(await take(hand, { do: 'click', control: 'batches.new' })).toEqual({ ok: true });
  expect(heard).toEqual(['pointerover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  expect(document.activeElement).toBe(element);
  expect(element.dataset.copilot).toBe('here');
});

test('what is closed, off, or covered by something else is left alone, and why is said', async () => {
  const closed = put('signIn.open');
  closed.hand.setSpeed('just_do_it');
  expect(await take(closed.hand, { do: 'click', control: 'signIn.open' })).toMatchObject({ why: 'closed' });
  closed.element.remove();
  const off = put('batches.new');
  off.registry.register({ ...control('batches.new'), label: 'x', kind: 'button', disabledWhy: 'Not yet' });
  expect(await take(off.hand, { do: 'click', control: 'batches.new' })).toEqual({
    ...{ ok: false, why: 'disabled', says: 'Not yet' },
  });
  off.element.remove();
  const under = put('batches.new');
  delete under.element.dataset.top;
  under.hand.setSpeed('just_do_it');
  expect(await take(under.hand, { do: 'click', control: 'batches.new' })).toMatchObject({ why: 'out_of_reach' });
  expect([closed, off, under].flatMap(({ heard }) => heard)).toEqual([]);
});

test('after "stop" a step that comes late does nothing, until new work is begun', async () => {
  const { hand, heard } = put('batches.new');
  hand.setSpeed('just_do_it');
  hand.stop();
  expect(await take(hand, { do: 'click', control: 'batches.new' })).toEqual({ ok: false, why: 'stopped' });
  expect(heard).toEqual([]);
  hand.start();
  expect(await take(hand, { do: 'click', control: 'batches.new' })).toEqual({ ok: true });
});
