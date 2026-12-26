import type { Spot } from '@caresim/ui';
import { wholeOf } from './on-page.ts';

// Where the sparrow stands. Its feet are on the control's top edge near the right end, and never on its words (design
// system, CopilotSparrow).

type Box = { left: number; right: number; top: number; bottom: number };

/** What all its standing pictures fill, measured from its feet: parts of the picture's width. */
const BODY = { left: 0.4, right: 0.45, up: 0.8 };
/** From one place that is tried to the next. */
const STEP = 8;

/** The width of the picture, from the design's own size. */
function sizeOfBird(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sparrow')) || 84;
}

const bodyAt = ({ x, y }: Spot, size: number): Box => ({
  ...{ left: x - BODY.left * size, right: x + BODY.right * size },
  ...{ top: y - BODY.up * size, bottom: y },
});
const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The lines of text inside an element, as they are drawn. */
function linesIn(element: Element): DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(element);
  return [...range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0);
}

/** A control's own words: those inside it, and its name above it. */
export function wordsAround(element: HTMLElement): DOMRect[] {
  const names = 'labels' in element && element.labels instanceof NodeList ? [...element.labels] : [];
  const legend = element.closest('fieldset')?.querySelector('legend');
  const all = [wholeOf(element), ...names, legend].filter((one) => one instanceof Element);
  return [...new Set(all)].flatMap(linesIn);
}

/** How much of the page must be free above a control for the whole bird. */
export const roomAbove = (): number => BODY.up * sizeOfBird();

export function spotOn(element: HTMLElement): Spot {
  const size = sizeOfBird();
  const { left, right, top, bottom } = wholeOf(element).getBoundingClientRect();
  const words = wordsAround(element);
  const free = (spot: Spot) => !words.some((line) => meet(bodyAt(spot, size), line));
  const [first, last] = [BODY.left * size, window.innerWidth - BODY.right * size];
  const inside = (x: number) => Math.min(last, Math.max(first, x));

  // At the very top of a page it would be cut off, so there it stands beside the control. Its pictures look to the left.
  if (top < BODY.up * size && bottom >= BODY.up * size) {
    const beside = [right + first, left - BODY.right * size].find((x) => x >= first && x <= last);
    if (beside !== undefined) return { x: beside, y: bottom };
  }
  const [end, begin] = [inside(right - BODY.right * size), inside(left + first)];
  if (end <= begin) {
    const middle = { x: inside((left + right) / 2), y: top };
    if (free(middle)) return middle;
  }
  for (let x = end; x >= begin; x -= STEP) if (free({ x, y: top })) return { x, y: top };
  // Its name above fills the whole width: on top of that name.
  return { x: end, y: Math.min(top, ...words.map((line) => line.top)) };
}

/** Where it rests: on the white line at the foot of the side band, or on the bar of a phone. */
export function restingPlace(): Spot {
  const size = sizeOfBird();
  const corner = { x: window.innerWidth - BODY.right * size, y: window.innerHeight };
  const bar = document.querySelector('nav.dado')?.getBoundingClientRect();
  if (!bar) return corner;
  const isBand = bar.height >= window.innerHeight * 0.9;
  if (isBand) return { x: bar.right - BODY.right * size, y: Math.min(bar.bottom, window.innerHeight) };
  return bar.bottom >= window.innerHeight - 1 ? { ...corner, y: bar.top } : corner;
}
