import type { ControlEntry } from '@caresim/ui';
import { TIME, wantsLessMotion } from '@caresim/ui';
import type { Cover } from './cover.ts';
import { choose, closeWhatIsOpen, isTypable, press, type Typable, type } from './events.ts';
import { createFlight } from './flight.ts';
import { findControl } from './list.ts';
import { lookAt } from './look.ts';
import { elementOf, isCritical, isThere, pressPoint, stopScrolling, wholeOf } from './on-page.ts';
import { isOpen } from './pages.ts';
import { watchPerson } from './person.ts';
import type { ControlRegistry } from './registry.ts';
import { AFTER_TYPING, type Calls, settled, sleep } from './settle.ts';
import { roomAbove } from './spot.ts';

/** One step. The controls, the words and the pages are as the Copilot was shown them, so with marks for names and IDs. */
export type Step =
  | { do: 'click'; control: string }
  | { do: 'type'; control: string; text: string }
  /** One of several, by its words. "on" or "off" for a tick. A day, such as 2026-12-25, for a date. */
  | { do: 'choose'; control: string; value: string }
  /** Lands there and looks at it. Whatever is to be done, the person does. */
  | { do: 'point'; control: string }
  | { do: 'open'; page: string }
  | { do: 'scroll'; to: 'up' | 'down' }
  | { do: 'wait' };

export type Why =
  /** A person must press it (INV-10). */
  | 'critical'
  | 'closed'
  | 'not_on_page'
  | 'out_of_reach'
  | 'disabled'
  | 'cannot_do_that'
  | 'no_such_choice'
  /** The page did not take it as it was typed or chosen. */
  | 'not_taken'
  | 'no_such_page'
  | 'did_not_open'
  /** The person stopped it, and the page is no longer as it was. Whoever plans the steps looks again. */
  | 'page_changed'
  /** The person ended the work. */
  | 'stopped'
  /** It was done, and the page did not come to rest. */
  | 'not_settled';
/** "says": the page's own words, with marks for names. */
export type Result = { ok: true } | { ok: false; why: Why; says?: string };

export interface HandParts {
  registry: ControlRegistry;
  cover: Cover;
  calls: Calls;
  /** Goes to a page of the app. */
  go: (path: string) => void;
}

class Refused extends Error {
  readonly why: Why;
  readonly says: string | undefined;
  constructor(why: Why, says?: string) {
    super(why);
    this.why = why;
    this.says = says;
  }
}

type Speed = 'show_me' | 'just_do_it';
type Target = { entry: ControlEntry; element: HTMLElement };
/** "waiting": a person must press what the sparrow looks at. */
export type Doing = 'nothing' | 'working' | 'paused' | 'waiting';
/** What a step has done so far, for when the person stops it in the middle. */
type Progress = {
  /** What it is for has happened, and must not happen twice. Only the page has still to come to rest. */
  acted: boolean;
  typed?: { field: Typable; before: string; now: string; whole: boolean };
};

/** Thrown by every wait at the moment the person stops it, so that nothing after it happens. */
const INTERRUPTED = new Error('The person stopped it');

/** How long it waits for something that is not there yet, and how often it looks. */
const PATIENCE = 5000;
const LOOK_AGAIN = 100;
/** Letters come on twos, like everything of clay. A long text comes in as many strokes as this, several letters each. */
const STROKES = 48;
/** Three years of months. */
const MONTHS = 36;

const itself = (element: HTMLElement) => element;
const letters = new Intl.Segmenter();
const same = (a: string, b: string) =>
  a.normalize('NFC').trim().toLowerCase() === b.normalize('NFC').trim().toLowerCase();

/** The Copilot's hand: it does one step at a time with what is in the control list, and knows no page (SDD 14.3). */
export function createHand({ registry, cover, calls, go }: HandParts) {
  const flight = createFlight();
  let speed: Speed = 'show_me';
  let doing: Doing = 'nothing';
  const listeners = new Set<() => void>();
  const setDoing = (next: Doing) => {
    if (doing === next) return;
    doing = next;
    for (const listener of listeners) listener();
  };

  /** One stretch of work, up to the next time the person stops it. */
  let stretch = new AbortController();
  let unwatch: (() => void) | undefined;
  let onward: { promise: Promise<void>; resolve: () => void } | undefined;
  let ended = false;
  /** Stopped for good. A step that comes late, such as from a slow answer, does nothing until new work is begun. */
  let isOver = false;
  let leaving: AbortController | undefined;
  let waitsFor: { element: HTMLElement; label: string } | undefined;
  /** The end of looking after a control that a person must press. */
  let stopWaiting: (() => void) | undefined;
  let progress: Progress = { acted: false };
  let left = '';

  /** What is on the page and in its fields, apart from the Copilot's own controls. */
  const stateOfPage = () =>
    JSON.stringify([
      window.location.pathname,
      registry
        .entries()
        .flatMap(({ id, value, disabledWhy }) => (id.startsWith('copilot.') ? [] : [[id, value, disabledWhy]])),
    ]);

  function pause() {
    if (doing !== 'working') return;
    stretch.abort(INTERRUPTED);
    flight.hold(true);
    // By hand: Promise.withResolvers is missing on iPhones before iOS 17.4, and we support 16.4 (SDD 3.2).
    let resolve = () => {};
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    onward = { promise, resolve };
    // At once: whatever comes after this may be the person's.
    left = stateOfPage();
    setDoing('paused');
  }
  function begin() {
    leaving?.abort(INTERRUPTED);
    stopWaiting?.();
    unwatch?.();
    unwatch = watchPerson(pause);
    stretch = new AbortController();
    flight.hold(false);
    setDoing('working');
  }
  function goOn() {
    if (doing !== 'paused') return;
    begin();
    onward?.resolve();
  }
  /** A text that will not be finished goes back to what stood there before, unless the person has changed it. */
  function takeBackHalf() {
    const { typed } = progress;
    if (typed && !typed.whole && typed.field.isConnected && typed.field.value === typed.now)
      type(typed.field, typed.before, '');
    progress = { acted: false };
  }
  /** Ends the work. */
  function stop() {
    isOver = true;
    takeBackHalf();
    ended = true;
    if (!stretch.signal.aborted) stretch.abort(INTERRUPTED);
    onward?.resolve();
    rest();
  }
  /** The sparrow flies home, and the person's mouse is no longer watched. */
  function rest() {
    unwatch?.();
    unwatch = undefined;
    stopWaiting?.();
    flight.hold(false);
    setDoing('nothing');
    leaving?.abort(INTERRUPTED);
    leaving = new AbortController();
    // Interrupted when the next work begins. Then it is on the page already.
    flight.home(leaving.signal).then(flight.hide, () => {});
  }

  /** The first lock (SDD 14.5): it lands there, looks down, and a person must press. What it looks at gets no focus. */
  async function showWhatToPress(id: string, signal: AbortSignal) {
    const element = elementOf(id);
    if (!element || !isThere(element)) return;
    await bringIntoView(wholeOf(element), signal, true);
    await flight.to(element, signal, true);
    flight.look();
    flight.mark(element, 'press');
    // It has only just come under their finger. A press in this moment was meant for something else, and counts for nothing.
    await sleep(TIME.place, signal).catch(() => {});
    if (isOver) return;
    flight.hold(false);
    // It is the person's turn: from here on their mouse and keys stop nothing, and their press goes where they mean it.
    unwatch?.();
    unwatch = undefined;
    waitsFor = { element, label: registry.find(id)?.label ?? '' };
    setDoing('waiting');
    const onPress = (event: Event) => {
      if (event.isTrusted && event.target instanceof Node && element.contains(event.target)) rest();
    };
    // The question may be closed without a press.
    const look = setInterval(() => isThere(element) || rest(), LOOK_AGAIN);
    window.addEventListener('click', onPress, { capture: true });
    stopWaiting = () => {
      clearInterval(look);
      window.removeEventListener('click', onPress, { capture: true });
      stopWaiting = undefined;
    };
  }

  /** Every reason not to touch it. Asked again right before each touch, because a page can change under the sparrow. */
  function allowed(id: string): Target {
    const named = findControl(id)?.entry;
    const element = elementOf(id);
    if (isCritical(id, element)) throw new Refused('critical');
    if (named?.closed) throw new Refused('closed');
    const entry = registry.find(id);
    if (!named || !element || !entry || !isThere(element)) throw new Refused('not_on_page');
    if (entry.risk === 'critical') throw new Refused('critical');
    if (entry.disabledWhy || element.matches(':disabled')) throw new Refused('disabled', entry.disabledWhy);
    return { entry, element };
  }

  /** The page scrolls first, so that the control and the whole bird on it can be seen. */
  async function bringIntoView(whole: HTMLElement, signal: AbortSignal, flies: boolean) {
    const room = flies ? roomAbove() : 0;
    const isSeen = () => {
      const { top, bottom, height } = whole.getBoundingClientRect();
      const isWhole = bottom <= window.innerHeight || height + room > window.innerHeight;
      return top >= room && isWhole && pressPoint(whole) !== undefined;
    };
    if (isSeen()) return;
    const isSmooth = flies && !wantsLessMotion();
    whole.scrollIntoView({ block: 'center', inline: 'nearest', behavior: isSmooth ? 'smooth' : 'instant' });
    if (!isSmooth) return;
    // The browser would scroll on to the end by itself.
    const stop = () => stopScrolling(whole);
    signal.addEventListener('abort', stop);
    try {
      for (let before = Number.NaN; ; ) {
        const { top } = whole.getBoundingClientRect();
        if (top === before) return;
        before = top;
        await sleep(TIME.frame, signal);
      }
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }

  /** Waits for it, and gives it only when a finger could press it there. */
  async function reach(id: string, signal: AbortSignal, part = itself, flies = speed === 'show_me'): Promise<Target> {
    const until = performance.now() + PATIENCE;
    for (;;) {
      signal.throwIfAborted();
      try {
        const target = allowed(id);
        const whole = wholeOf(part(target.element));
        await bringIntoView(whole, signal, flies);
        if (!pressPoint(whole)) throw new Refused('out_of_reach');
        return target;
      } catch (problem) {
        // Only what may still come is waited for. What a person must press, or what is closed, stays so.
        const mayCome = problem instanceof Refused && ['not_on_page', 'out_of_reach'].includes(problem.why);
        if (!mayCome || !findControl(id) || performance.now() > until) throw problem;
      }
      await sleep(LOOK_AGAIN, signal);
    }
  }

  /** Brings the sparrow there. The control may be another one afterwards, so it is looked up again. */
  async function visit(id: string, signal: AbortSignal, part = itself, flies = speed === 'show_me'): Promise<Target> {
    const { element } = await reach(id, signal, part, flies);
    if (flies) await flight.to(part(element), signal);
    const target = flies ? await reach(id, signal, part, flies) : { ...allowed(id), element };
    flight.mark(part(target.element));
    return target;
  }

  /** Does it at the moment the beak is down, if it is still allowed then. */
  async function peck(id: string, does: () => void, signal: AbortSignal) {
    const act = () => {
      allowed(id);
      does();
    };
    if (speed === 'show_me') await flight.tap(act, signal);
    else act();
  }

  function touch(element: HTMLElement): void {
    const point = pressPoint(element);
    if (!point) throw new Refused('out_of_reach');
    press(element, point);
  }

  async function click(id: string, signal: AbortSignal, acted = () => {}) {
    const { element } = await visit(id, signal);
    if (element instanceof HTMLFieldSetElement) throw new Refused('cannot_do_that');
    await peck(
      id,
      () => {
        touch(element);
        acted();
      },
      signal,
    );
  }

  async function write(id: string, text: string, own: Progress, signal: AbortSignal) {
    const { element: field } = await visit(id, signal);
    if (!isTypable(field)) throw new Refused('cannot_do_that');
    const all = Array.from(letters.segment(text), ({ segment }) => segment);
    const atOnce = speed === 'just_do_it' ? Math.max(1, all.length) : Math.ceil(all.length / STROKES) || 1;
    if (own.typed?.field.isConnected && own.typed.field.value !== own.typed.now) throw new Refused('page_changed');
    const goesOn = own.typed?.field === field && own.typed.now === field.value && all.length > 0;
    const { before } = (goesOn && own.typed) || { before: field.value };
    let n = 0;
    if (goesOn) while (n < all.length && all.slice(0, n).join('') !== field.value) n += atOnce;
    else await peck(id, () => touch(field), signal);
    // It replaces what is there, as if it had been selected.
    if (all.length === 0) type(field, '', 'Backspace');
    for (let isFirst = true; n < all.length; n += atOnce, isFirst = false) {
      if (!isFirst) await sleep(TIME.frame, signal);
      allowed(id);
      if (!field.isConnected) throw new Refused('not_on_page');
      // Changed without a key, such as by voice typing: these are the person's words.
      if (!isFirst && field.value !== own.typed?.now) throw new Refused('page_changed');
      const now = all.slice(0, n + atOnce).join('');
      type(field, now, all.slice(n, n + atOnce).join(''));
      own.typed = { field, before, now, whole: n + atOnce >= all.length };
    }
    if (field.value !== text.replace(/\r\n?/g, '\n')) throw new Refused('not_taken');
  }

  /** The day's own button in an open calendar carries the day in its name, and so do its neighbours. */
  async function pickDay(id: string, day: string, signal: AbortSignal) {
    const inside = `${id}.calendar.`;
    const days = () =>
      registry.entries().flatMap((one) => {
        const shown = one.id.startsWith(inside) ? one.id.slice(inside.length) : '';
        return /^\d{4}-\d{2}-\d{2}$/.test(shown) ? [shown] : [];
      });
    if (days().length === 0) await click(id, signal);
    try {
      for (let turned = 0; turned <= MONTHS; turned += 1) {
        for (const until = performance.now() + PATIENCE; days().length === 0; await sleep(LOOK_AGAIN, signal))
          if (performance.now() > until) throw new Refused('out_of_reach');
        const shown = days().sort();
        if (shown.includes(day)) return await click(inside + day, signal);
        await click(inside + (day < (shown[0] ?? '') ? 'earlier' : 'later'), signal);
        await settled(calls, signal);
      }
      throw new Refused('no_such_choice');
    } catch (problem) {
      if (problem instanceof Refused) closeWhatIsOpen();
      throw problem;
    }
  }

  async function pick(id: string, value: string, signal: AbortSignal) {
    const { entry, element: found } = await reach(id, signal);
    if (entry.kind === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Refused('no_such_choice');
      return entry.value === value ? undefined : pickDay(id, value, signal);
    }
    if (found instanceof HTMLFieldSetElement) {
      const radioIn = (group: HTMLElement) => {
        const all = [...group.querySelectorAll<HTMLInputElement>('input[type=radio]')];
        const radio = all.find((one) =>
          same(one.closest('label')?.querySelector('span')?.firstChild?.textContent ?? '', value),
        );
        if (!radio) throw new Refused('no_such_choice');
        if (radio.disabled) throw new Refused('disabled');
        return radio;
      };
      if (radioIn(found).checked) return;
      const { element } = await visit(id, signal, radioIn);
      return peck(id, () => touch(radioIn(element)), signal);
    }
    if (found instanceof HTMLSelectElement) {
      const optionIn = (select: HTMLElement) => {
        const all = select instanceof HTMLSelectElement ? [...select.options] : [];
        const option = all.find((one) => !one.disabled && same(one.label, value));
        if (!option) throw new Refused('no_such_choice');
        return option;
      };
      if (optionIn(found).selected) return;
      const { element } = await visit(id, signal);
      if (!(element instanceof HTMLSelectElement)) throw new Refused('cannot_do_that');
      const { label } = optionIn(element);
      await peck(
        id,
        () => {
          element.focus({ preventScroll: true });
          choose(element, optionIn(element).value);
        },
        signal,
      );
      if (element.isConnected && element.selectedOptions[0]?.label !== label) throw new Refused('not_taken');
      return;
    }
    if (!(found instanceof HTMLInputElement && found.type === 'checkbox')) throw new Refused('cannot_do_that');
    if (value !== 'on' && value !== 'off') throw new Refused('no_such_choice');
    const isSo = (element: HTMLElement) => element instanceof HTMLInputElement && element.checked === (value === 'on');
    if (isSo(found)) return;
    const { element } = await visit(id, signal);
    await peck(id, () => isSo(element) || touch(element), signal);
  }

  async function open(path: string, signal: AbortSignal) {
    if (!isOpen(path)) throw new Refused('no_such_page');
    const from = window.location.pathname;
    if (from === path) return;
    // By a link of the page, if there is one, as a person would. A page may ask before somebody leaves it.
    const link = registry.entries().find(({ id, kind }) => {
      const element = kind === 'link' && !findControl(id)?.entry.closed ? elementOf(id) : undefined;
      return element instanceof HTMLAnchorElement && element.pathname === path && isThere(element);
    });
    if (link) await click(link.id, signal);
    else go(path);
    for (const until = performance.now() + PATIENCE; window.location.pathname === from; await sleep(LOOK_AGAIN, signal))
      if (performance.now() > until) throw new Refused('did_not_open');
  }

  async function act(step: Step, own: Progress, signal: AbortSignal): Promise<void> {
    switch (step.do) {
      case 'click':
        return click(cover.open(step.control), signal, () => {
          own.acted = true;
        });
      case 'type':
        return write(cover.open(step.control), cover.open(step.text), own, signal);
      case 'choose':
        return pick(cover.open(step.control), cover.open(step.value), signal);
      case 'point':
        await visit(cover.open(step.control), signal, undefined, true);
        return flight.look();
      case 'open':
        return open(cover.open(step.page), signal);
      case 'scroll':
        return window.scrollBy({ top: (step.to === 'up' ? -0.8 : 0.8) * window.innerHeight });
      case 'wait':
        return;
    }
  }

  /** The person has stopped it. Waits until they say "Continue", and tells whether the page is still as it was. */
  async function untilGoOn(): Promise<'same' | 'changed' | 'stopped'> {
    await onward?.promise;
    if (ended) return 'stopped';
    return stateOfPage() === left ? 'same' : 'changed';
  }

  let isTaking = false;
  async function take(step: Step): Promise<Result> {
    if (isTaking) throw new Error('One step at a time');
    if (isOver) return { ok: false, why: 'stopped' };
    isTaking = true;
    try {
      return await carryOut(step);
    } finally {
      isTaking = false;
    }
  }
  async function carryOut(step: Step): Promise<Result> {
    const own: Progress = { acted: false };
    progress = own;
    ended = false;
    let critical: string | undefined;
    if (doing !== 'working' && doing !== 'paused') begin();
    for (;;) {
      if (doing === 'paused') {
        const page = await untilGoOn();
        if (page !== 'same') return { ok: false, why: page === 'stopped' ? 'stopped' : 'page_changed' };
      }
      const { signal } = stretch;
      try {
        if (critical !== undefined) {
          await showWhatToPress(critical, signal);
          return { ok: false, why: 'critical' };
        }
        if (!own.acted) await act(step, own, signal);
        own.acted = true;
        if (step.do === 'type') await sleep(AFTER_TYPING, signal);
        return (await settled(calls, signal)) ? { ok: true } : { ok: false, why: 'not_settled' };
      } catch (problem) {
        if (problem instanceof Refused) {
          const { why, says } = problem;
          if (why === 'critical' && 'control' in step) {
            critical = cover.open(step.control);
            continue;
          }
          return { ok: false, why, ...(says === undefined ? {} : { says: cover.cover(says) }) };
        }
        if (problem !== INTERRUPTED) throw problem;
        const page = await untilGoOn();
        if (page === 'stopped') return { ok: false, why: 'stopped' };
        if (page === 'changed' && !own.acted) {
          takeBackHalf();
          return { ok: false, why: 'page_changed' };
        }
      }
    }
  }

  return {
    /** What the Copilot is shown of the page now. Nothing: it is away here. */
    look: () => lookAt(registry, cover),
    setSpeed: (next: Speed) => {
      speed = next;
    },
    /** Does one step and waits until the page is at rest. The next one is given when this has ended. */
    take,
    doing: () => doing,
    /** What a person must press, while it waits for that. */
    waitsFor: () => waitsFor,
    onDoing: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** New work, asked for by a person. Without it nothing begins after "stop" or "end". */
    start: () => {
      isOver = false;
    },
    pause,
    goOn,
    stop,
    /** The work is done. */
    rest,
    /** Somebody else is here now: nothing goes on, and nothing is left on the page. */
    end: () => {
      stop();
      leaving?.abort(INTERRUPTED);
      flight.hide();
    },
    flight,
  };
}
export type Hand = ReturnType<typeof createHand>;
