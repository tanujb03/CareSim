import { BEAK_DOWN, PECK, type SparrowProps, type Spot, TIME, WAIT, wantsLessMotion } from '@caresim/ui';
import { isThere } from './on-page.ts';
import { sleep } from './settle.ts';
import { restingPlace, spotOn } from './spot.ts';

/** The sparrow on the page: where it is, and what it does there. Its component only draws this. */
export interface Flight {
  /** Nothing: it is not shown. */
  now(): SparrowProps | undefined;
  onChange(listener: () => void): () => void;
  /** Flies to a control and lands. */
  to(element: HTMLElement, signal: AbortSignal, asks?: boolean): Promise<void>;
  /** Pecks, and calls "beakIsDown" at the right moment. */
  tap(beakIsDown: () => void, signal: AbortSignal): Promise<void>;
  /** Stands still and looks down at what a person must press. */
  look(): void;
  /** Puts the ring on a control without flying there. */
  mark(element: HTMLElement | undefined, how?: 'here' | 'press'): void;
  /** Flies back to where it rests. */
  home(signal: AbortSignal): Promise<void>;
  /** Stops it in the air, or lets it go on. */
  hold(held: boolean): void;
  hide(): void;
}

export function createFlight(): Flight {
  let state: SparrowProps | undefined;
  let perch: HTMLElement | undefined;
  let isAsking = false;
  let marked: HTMLElement | undefined;
  const listeners = new Set<() => void>();
  const set = (next: SparrowProps | undefined) => {
    state = next;
    for (const listener of listeners) listener();
  };
  /** Stopped in the air it is somewhere on its way. Only the page knows where. */
  const place = (): Spot => {
    const box = state && document.querySelector('.sparrow-page .sparrow')?.getBoundingClientRect();
    return box ? { x: box.left, y: box.top } : (state?.at ?? restingPlace());
  };
  /** The page moved under it. */
  const follow = () => {
    if (!state || state.pose === 'fly' || !perch?.isConnected || !isThere(perch)) return;
    const at = spotOn(perch, isAsking);
    if (at.x !== state.at.x || at.y !== state.at.y) set({ ...state, from: at, at });
  };
  const watch = (on: boolean) => {
    const change = on ? window.addEventListener : window.removeEventListener;
    change('scroll', follow, { capture: true });
    change('resize', follow);
  };

  async function fly(at: Spot, signal: AbortSignal) {
    const from = place();
    if (!state) watch(true);
    const isFar = Math.hypot(at.x - from.x, at.y - from.y) > 1;
    if (isFar && !wantsLessMotion()) {
      set({ from, at, pose: 'fly' });
      await sleep(TIME.place, signal);
    }
    set({ from: at, at, pose: 'land' });
  }

  const mark: Flight['mark'] = (element, how = 'here') => {
    if (marked !== element) marked?.removeAttribute('data-copilot');
    marked = element;
    element?.setAttribute('data-copilot', how);
  };

  return {
    now: () => state,
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async to(element, signal, asks = false) {
      // Going on where it was stopped: half a text there never stands without its ring.
      if (marked !== element) mark(undefined);
      perch = element;
      isAsking = asks;
      await fly(spotOn(element, asks), signal);
      follow();
      await sleep(WAIT.landed, signal);
    },
    async tap(beakIsDown, signal) {
      if (state) set({ ...state, pose: 'tap' });
      await sleep(BEAK_DOWN * TIME.frame, signal);
      beakIsDown();
      await sleep((PECK - BEAK_DOWN) * TIME.frame, signal);
      if (state) set({ ...state, pose: 'land' });
    },
    look: () => state && set({ ...state, pose: 'look' }),
    mark,
    async home(signal) {
      mark(undefined);
      if (!state) return;
      perch = undefined;
      await fly(restingPlace(), signal);
    },
    hold: (held) => state && set({ ...state, held }),
    hide: () => {
      mark(undefined);
      perch = undefined;
      watch(false);
      set(undefined);
    },
  };
}
