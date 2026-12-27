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

/** Where it stands. Its pictures look to the left. "turned": it stands left of the control, and looks to the right.
 * "noRoom": it would cover the question wherever it stands, so it is not drawn there. */
export type Stand = Spot & { turned?: boolean; noRoom?: boolean };

const bodyAt = ({ x, y, turned = false }: Stand, size: number): Box => ({
  left: x - (turned ? BODY.right : BODY.left) * size,
  right: x + (turned ? BODY.left : BODY.right) * size,
  top: y - BODY.up * size,
  bottom: y,
});
type Size = { width: number; height: number };
/** How far two boxes are from each other. */
const apart = (a: Box, b: Box) =>
  Math.hypot(Math.max(a.left - b.right, b.left - a.right, 0), Math.max(a.top - b.bottom, b.top - a.bottom, 0));
/** How much two boxes lie on each other. */
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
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

/** Every place on the screen where a box of this size fits, the nearest to the control first. */
function nearest(control: Box, box: Size): Spot[] {
  const places: (Spot & { far: number })[] = [];
  const middle = { x: (control.left + control.right) / 2, y: (control.top + control.bottom) / 2 };
  for (let y = 0; y + box.height <= window.innerHeight; y += STEP)
    for (let x = 0; x + box.width <= window.innerWidth; x += STEP)
      places.push({ x, y, far: Math.hypot(x + box.width / 2 - middle.x, y + box.height / 2 - middle.y) });
  return places.sort((a, b) => a.far - b.far);
}

/** "asks": a person must press it, so nothing of the question may be covered either. */
export function spotOn(element: HTMLElement, asks = false): Stand {
  const size = sizeOfBird();
  const control = wholeOf(element).getBoundingClientRect();
  const { left, right, top, bottom } = control;
  const words = asks ? wordsBefore(element) : wordsAround(element);
  const free = (spot: Stand) => !words.some((line) => meet(bodyAt(spot, size), line));
  const [first, last] = [BODY.left * size, window.innerWidth - BODY.right * size];
  const inside = (x: number) => Math.min(last, Math.max(first, x));
  // Beside the control, at its foot, or as low as its head needs. It looks at the control from either side.
  const foot = Math.max(bottom, BODY.up * size);
  const beside: Stand[] = [
    ...(right + first <= last ? [{ x: right + first, y: foot }] : []),
    ...(left - (BODY.left + BODY.right) * size >= 0 ? [{ x: left - first, y: foot, turned: true }] : []),
  ];

  // At the very top of a page it would be cut off on top.
  const [next] = beside;
  if (top < BODY.up * size && next) return beside.find(free) ?? next;
  const [end, begin] = [inside(right - BODY.right * size), inside(left + first)];
  if (end <= begin) {
    const middle = { x: inside((left + right) / 2), y: top };
    if (free(middle)) return middle;
  }
  for (let x = end; x >= begin; x -= STEP) if (free({ x, y: top })) return { x, y: top };
  if (asks) {
    const near = beside.find(free);
    if (near) return near;
    // A narrow screen has no room on either side. Then it stands as near as it can without covering a word.
    const body = { width: (BODY.left + BODY.right) * size, height: BODY.up * size };
    const stands = nearest(control, body).map(({ x, y }): Stand => {
      const turned = x + body.width / 2 < (left + right) / 2;
      return { x: x + (turned ? BODY.right : BODY.left) * size, y: y + body.height, turned };
    });
    return stands.find((spot) => free(spot) && !meet(bodyAt(spot, size), control)) ?? { x: end, y: top, noRoom: true };
  }
  // Its name above fills the whole width: on top of that name.
  return { x: end, y: Math.min(top, ...words.map((line) => line.top)) };
}

/**
 * "names": it stands no nearer to its button than to something else, so it has to name it. "covers": there is no place
 * where it lies on no words.
 */
type NoteSpot = Spot & { names: boolean; covers: boolean };
/** Where "Please press this yourself" stands: near the button and on no words. */
export function noteSpot(element: HTMLElement, bird: Stand, note: Size): NoteSpot {
  const size = sizeOfBird();
  const control = wholeOf(element).getBoundingClientRect();
  const { left, right, top, bottom } = control;
  const words = wordsBefore(element);
  const root = element.closest('[role=dialog]') ?? element.closest('main') ?? document.body;
  const others = [...root.querySelectorAll('[data-control]')].filter(
    (one) => !element.contains(one) && !one.contains(element),
  );
  const boxes = others.map((one) => one.getBoundingClientRect());
  const body = bird.noRoom ? { left: 0, right: 0, top: 0, bottom: 0 } : bodyAt(bird, size);
  const boxAt = ({ x, y }: Spot) => ({ left: x, right: x + note.width, top: y, bottom: y + note.height });
  const isFree = (spot: Spot) => ![...words, ...boxes, control, body].some((other) => meet(boxAt(spot), other));
  /** Nearer to its own button than to any other control, so nobody takes it for another one's. */
  const isMeant = (spot: Spot) => {
    const box = boxAt(spot);
    return boxes.every((other) => apart(box, control) < apart(box, other));
  };
  const isRight = (spot: Spot) => isFree(spot) && isMeant(spot);
  const fits = ({ x, y }: Spot) =>
    x >= 0 && y >= 0 && x + note.width <= window.innerWidth && y + note.height <= window.innerHeight;
  const places = [
    { x: left, y: bottom + 2 * STEP },
    { x: body.right + STEP, y: top - note.height - STEP },
    { x: left, y: top - note.height - STEP },
    { x: right + 2 * STEP, y: top },
    { x: body.left - note.width - STEP, y: top - note.height - STEP },
  ].filter(fits);
  const near = places.find(isRight) ?? nearest(control, note).find(isRight);
  // On a phone the next button is right below, and the question right above. Then it says which button it means.
  if (near) return { ...near, names: false, covers: false };
  const all = nearest(control, note);
  // A question that fills the whole window: where it covers least, and never on the button. It moves when they scroll.
  const covers = (spot: Spot) =>
    [...words, ...boxes].reduce((sum, other) => sum + shared(boxAt(spot), other), meet(boxAt(spot), control) ? 1e9 : 0);
  const least = () =>
    all.reduce((best, spot) => (covers(spot) < covers(best) ? spot : best), all[0] ?? { x: STEP, y: STEP });
  const free = all.find(isFree);
  return { ...(free ?? least()), names: true, covers: !free };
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
