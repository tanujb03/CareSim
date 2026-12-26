/** Calls to the API: how many are on their way, and how many there have been. */
export type Calls = () => { open: number; made: number };

/** Rejects at once when "signal" says stop, so nothing after it happens. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done, stop) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onStop);
      done();
    }, ms);
    const onStop = () => {
      clearTimeout(timer);
      stop(signal.reason);
    };
    signal.addEventListener('abort', onStop, { once: true });
  });
}

/** After the last letter a page may wait before it searches: People waits 250 ms. */
export const AFTER_TYPING = 300;
/** Looking twice with this between. */
const APART = 300;
/** Longer than any answer of a server that is awake. */
const LONGEST = 15_000;

/** Movement that ends. A lamp that burns for as long as one waits is no sign of work, and the sparrow is not the page. */
const isMoving = (): boolean =>
  document.getAnimations().some(({ playState, effect }) => {
    const target = effect instanceof KeyframeEffect ? effect.target : null;
    return (
      playState === 'running' &&
      effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY &&
      !target?.closest('.sparrow-layer')
    );
  });

/** Where every control stands, and how much there is on the page. */
function layout(calls: Calls): string {
  const places = [...document.querySelectorAll<HTMLElement>('[data-control]')].map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return [element.dataset.control, ...[left, top, width, height].map(Math.round)].join(' ');
  });
  const { scrollHeight } = document.documentElement;
  return [window.location.pathname, calls().made, scrollHeight, document.body.textContent.length, ...places].join('\n');
}

/** Waits until the page is at rest: no call on its way, nothing moving, and the same layout twice. False: it never was. */
export async function settled(calls: Calls, signal: AbortSignal): Promise<boolean> {
  const until = performance.now() + LONGEST;
  let before: string | undefined;
  while (performance.now() < until) {
    const isStill = calls().open === 0 && !isMoving();
    const now = isStill ? layout(calls) : undefined;
    if (now !== undefined && now === before) return true;
    before = now;
    await sleep(APART, signal);
  }
  return false;
}
