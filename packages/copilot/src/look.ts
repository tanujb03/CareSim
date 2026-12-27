import type { CopilotScreen } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import type { ControlEntry } from '@caresim/ui';
import type { Cover } from './cover.ts';
import { shorten, shownControls } from './describe.ts';
import { findControl } from './list.ts';
import { elementOf, isThere } from './on-page.ts';
import { isOpen } from './pages.ts';
import type { ControlRegistry } from './registry.ts';

// The only door to an AI service: what the Copilot is shown of a page (API 3, CopilotScreen). Names, IDs and addresses
// are taken out here, once, on the way (SDD 18).

/** Never read out: what nobody sees, the way to other pages, which is in the control list, and what a page keeps private. */
const SKIPPED = 'script, style, noscript, svg, nav, textarea, [aria-hidden="true"], [inert], [data-private]';
/** Stands for a label that may hold a name anywhere. */
const PRIVATE = '(private)';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const holds = (id: string) => findControl(id)?.entry.holds;
/** Its words are kept back altogether. */
const isPrivate = (id: string) => holds(id) === 'words' || findControl(id)?.entry.closed === true;

/** The choices stand under the name of their own field, so that none is taken for something to press. */
function choicesOf(select: HTMLSelectElement): string {
  const open = [...select.options].filter((one) => !one.disabled).map((one) => tidy(one.label));
  return `Choices of ${tidy(select.labels[0]?.textContent ?? '')}: ${open.filter(Boolean).join(' | ')}`;
}

/** What a person can read on the page, one line for each piece. */
function wordsOf(element: Element): string[] {
  const id = element instanceof HTMLElement ? element.dataset.control : undefined;
  if (element.matches(SKIPPED) || (id !== undefined && isPrivate(id))) return [];
  if (element instanceof HTMLSelectElement) return isThere(element) ? [choicesOf(element)] : [];
  return [...element.childNodes].flatMap((child) => {
    if (child instanceof Element) return wordsOf(child);
    const words = child instanceof Text ? tidy(child.data) : '';
    return words && isThere(element) ? [words] : [];
  });
}

const inView = (element: HTMLElement): boolean => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

/** What a person could use now, in the order of the page. If it is too much, what is in view comes first. */
function usable(registry: ControlRegistry): ControlEntry[] {
  const all = registry.entries().flatMap((entry) => {
    const element = elementOf(entry.id);
    const { entry: named } = findControl(entry.id) ?? {};
    return element && named && !named.closed && isThere(element) ? [{ entry, element }] : [];
  });
  all.sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (all.length > LIMITS.controls) {
    const seen = all.filter(({ element }) => inView(element));
    const others = all.filter(({ element }) => !inView(element));
    all.splice(0, all.length, ...[...seen, ...others].slice(0, LIMITS.controls));
  }
  return all.map(({ entry }) => entry);
}

/** What is typed in the fields for names. */
function typedIn(entries: readonly ControlEntry[], kind: 'people' | 'groups'): string[] {
  return entries.flatMap(({ id, value }) => (value && holds(id) === kind ? value.split('\n') : []));
}

/** Nothing: this page is closed to it. */
export function lookAt(registry: ControlRegistry, cover: Cover): CopilotScreen | undefined {
  const { pathname } = window.location;
  if (!isOpen(pathname)) return undefined;
  const entries = usable(registry);
  cover.typed({ people: typedIn(entries, 'people'), groups: typedIn(entries, 'groups') });
  const covered = entries.map((entry): ControlEntry => {
    const { id, label, value, disabledWhy } = entry;
    return {
      ...entry,
      id: cover.coverId(id),
      label: holds(id) === 'words' ? PRIVATE : cover.cover(label),
      value: value === undefined || holds(id) === 'words' ? undefined : cover.cover(value),
      disabledWhy: disabledWhy === undefined ? undefined : cover.cover(disabledWhy),
    };
  });
  return {
    page: cover.coverId(pathname),
    controls: shownControls(covered),
    text: shorten(cover.cover(wordsOf(document.body).join('\n')), LIMITS.pageText),
    language: document.documentElement.lang || 'en',
  };
}
