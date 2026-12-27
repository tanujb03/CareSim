import { findControl } from './list.ts';

// Where a control is on the page, and whether a person could use it there.

/** Finds it by the mark that only a registered control carries. */
export function elementOf(id: string): HTMLElement | undefined {
  const [first, second] = document.querySelectorAll<HTMLElement>(`[data-control="${CSS.escape(id)}"]`);
  // Two of the same name: nobody could say which one is meant.
  return second ? undefined : first;
}

const isDrawn = (element: Element): boolean => {
  if (element.getClientRects().length === 0) return false;
  return !['hidden', 'collapse'].includes(getComputedStyle(element).visibility);
};
/** What an open question puts out of reach is hidden from screen readers too. */
const isAside = (element: Element): boolean => element.closest('[aria-hidden="true"], [inert]') !== null;
export const isThere = (element: Element): boolean => isDrawn(element) && !isAside(element);

/** What a person sees as the control: the whole line of a choice, not only its small box. */
export const wholeOf = (element: HTMLElement): HTMLElement =>
  (element.matches('input[type=checkbox], input[type=radio]') && element.closest('label')) || element;

const pointsOf = ({ left, right, top, bottom }: DOMRect): [x: number, y: number][] => {
  const y = (top + bottom) / 2;
  return [0.5, 0.15, 0.85].map((part) => [left + (right - left) * part, y]);
};

/** Where a finger could press it now: not out of view, and not under something else. */
export function pressPoint(element: HTMLElement): { x: number; y: number } | undefined {
  for (const [x, y] of pointsOf(element.getBoundingClientRect())) {
    const hit = document.elementFromPoint(x, y);
    if (hit && (element.contains(hit) || (hit.closest('label')?.contains(element) ?? false))) return { x, y };
  }
  return undefined;
}

/** Stops a smooth scroll where it is: of the page, and of every box around the control. */
export function stopScrolling(element: HTMLElement): void {
  for (let box: Element | null = element; box; box = box.parentElement)
    if (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth)
      box.scrollTo({ top: box.scrollTop, left: box.scrollLeft, behavior: 'instant' });
}

/** Whether a person must press it themselves. The list says so, and so does its mark. One is enough. */
export const isCritical = (id: string, element?: HTMLElement): boolean =>
  findControl(id)?.entry.risk === 'critical' || element?.dataset.risk === 'critical';
