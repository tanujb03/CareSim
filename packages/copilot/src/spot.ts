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
  const lines: DOMRect[] = [];
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    // What only a screen reader says is one pixel large.
    lines.push(...[...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1));
  }
  return lines;
}

/** A control's own words: those inside it, and its name above it. */
function wordsAround(element: HTMLElement): DOMRect[] {
  const names = 'labels' in element && element.labels instanceof NodeList ? [...element.labels] : [];
  const legend = element.closest('fieldset')?.querySelector('legend');
  const all = [wholeOf(element), ...names, legend].filter((one) => one instanceof Element);
  return [...new Set(all)].flatMap(linesIn);
}
/** Everything somebody must be able to read before they press: the whole question, or the page. */
function wordsBefore(element: HTMLElement): DOMRect[] {
  const root = element.closest('[role=dialog]') ?? element.closest('main') ?? document.body;
  const fields = [...root.querySelectorAll('input, select, textarea')].map((field) => field.getBoundingClientRect());
  return [...linesIn(root), ...fields.filter(({ width, height }) => width > 1 && height > 1)];
}

/** How much of the page must be free above a control for the whole bird. */
export const roomAbove = (): number => BODY.up * sizeOfBird();

/** "asks": a person must press it, so nothing of the question may be covered either. */
export function spotOn(element: HTMLElement, asks = false): Spot {
  const size = sizeOfBird();
  const { left, right, top, bottom } = wholeOf(element).getBoundingClientRect();
  const words = asks ? wordsBefore(element) : wordsAround(element);
  const free = (spot: Spot) => !words.some((line) => meet(bodyAt(spot, size), line));
  const [first, last] = [BODY.left * size, window.innerWidth - BODY.right * size];
  const inside = (x: number) => Math.min(last, Math.max(first, x));
  // Beside the control, at its foot, or as low as its head needs. Its pictures look to the left, so the right side comes first.
  const beside = [right + first, left - BODY.right * size]
    .filter((x) => x >= first && x <= last)
    .map((x) => ({ x, y: Math.max(bottom, BODY.up * size) }));

  // At the very top of a page it would be cut off on top.
  const [next] = beside;
  if (top < BODY.up * size && next) return beside.find(free) ?? next;
  const [end, begin] = [inside(right - BODY.right * size), inside(left + first)];
  if (end <= begin) {
    const middle = { x: inside((left + right) / 2), y: top };
    if (free(middle)) return middle;
  }
  for (let x = end; x >= begin; x -= STEP) if (free({ x, y: top })) return { x, y: top };
  if (asks) return beside.find(free) ?? { x: end, y: top };
  // Its name above fills the whole width: on top of that name.
  return { x: end, y: Math.min(top, ...words.map((line) => line.top)) };
}

/** Where "Please press this yourself" stands: near the control, and on no words. Of this size it is drawn. */
export function noteSpot(element: HTMLElement, bird: Spot, note: { width: number; height: number }): Spot {
  const size = sizeOfBird();
  const { left, right, top, bottom } = wholeOf(element).getBoundingClientRect();
  const words = wordsBefore(element);
  const [furthest, lowest] = [window.innerWidth - note.width - STEP, window.innerHeight - note.height - STEP];
  const body = bodyAt(bird, size);
  const places = [
    { x: body.right + STEP, y: top - note.height - STEP },
    { x: left, y: bottom + 2 * STEP },
    { x: right + 2 * STEP, y: top },
    { x: body.left - note.width - STEP, y: top - note.height - STEP },
  ].map(({ x, y }) => ({ x: Math.min(furthest, Math.max(STEP, x)), y: Math.min(lowest, Math.max(STEP, y)) }));
  const own = { left, right, top, bottom };
  const isFree = ({ x, y }: Spot) => {
    const box = { left: x, right: x + note.width, top: y, bottom: y + note.height };
    return ![...words, own, body].some((other) => meet(box, other));
  };
  return places.find(isFree) ?? { x: Math.min(furthest, Math.max(STEP, left)), y: Math.min(lowest, bottom + 2 * STEP) };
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
