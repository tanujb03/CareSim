import type { CopilotScreen } from '@caresim/contracts';

// A page as few short lines for a model. On a free plan a call may cost about 2,000 tokens (8,000 a minute and 200,000 a
// day, for everybody), and the page People alone would be about 8,000 as JSON.

type Control = CopilotScreen['controls'][number];

/** What a page may cost: about 1,500 tokens, at four letters each. */
export const PAGE_COST = 6000;
/** A letter outside the Latin ones costs a model about twice as much. */
export const costOf = (text: string): number => [...text].reduce((sum, letter) => sum + (letter > '\u024f' ? 2 : 1), 0);

/** How much is shown, from much to little: controls that are alike, letters of the page's text, letters of a label. */
const STEPS = [
  { alike: 12, text: 1600, label: 120 },
  { alike: 6, text: 1000, label: 100 },
  { alike: 3, text: 600, label: 80 },
  { alike: 2, text: 300, label: 60 },
  { alike: 1, text: 200, label: 40 },
] as const;
type Step = (typeof STEPS)[number];

/** Between these two lines stands what people wrote. The words themselves can never close it (INV-17). */
export const FENCE = { begin: '<<<PAGE', end: 'PAGE>>>' } as const;
/** One line, and without the sign that parts the columns. */
const oneLine = (text: string) =>
  text
    .replace(/<<<|>>>/g, ' ')
    .replaceAll('|', '/')
    .replace(/\s+/g, ' ')
    .trim();
const cut = (text: string, most: number) => {
  const line = oneLine(text);
  return line.length <= most ? line : `${line.slice(0, most - 1)}…`;
};

const MARKS = /\[(?:name|person|group|login|email) \d+\]|\bid-\d+\b/g;
const marksIn = (text: string) => new Set(text.match(MARKS) ?? []);

function lineOf({ id, kind, label, state }: Control, most: number): string {
  const { value, disabled, why } = state;
  return [
    id,
    kind,
    cut(label, most),
    ...(value === undefined ? [] : [`now: ${cut(value, most) || 'empty'}`]),
    ...(disabled ? [`off${why ? `: ${cut(why, most)}` : ''}`] : []),
  ].join(' | ');
}

/** Controls that do the same, such as the 100 rows of a table. Those that the request speaks of come first. */
function sorts(controls: readonly Control[], asked: ReadonlySet<string>): Control[][] {
  const all = new Map<string, Control[]>();
  for (const control of controls) {
    const sort = `${control.kind} ${control.risk} ${control.describe}`;
    all.set(sort, [...(all.get(sort) ?? []), control]);
  }
  const isAsked = ({ id, label }: Control) => [...marksIn(`${id} ${label}`)].some((mark) => asked.has(mark));
  return [...all.values()].map((some) => [...some.filter(isAsked), ...some.filter((one) => !isAsked(one))]);
}

/** Lines of the page that are not said by its controls already. The choices of a select are needed most. */
function textOf(screen: CopilotScreen, most: number): string {
  const said = new Set(screen.controls.flatMap(({ label, state }) => [oneLine(label), oneLine(state.value ?? '')]));
  const lines = [...new Set(screen.text.split('\n').map(oneLine))].filter((line) => line && !said.has(line));
  const isChoice = (line: string) => line.startsWith('Choices of ');
  let left = most;
  return [...lines.filter(isChoice), ...lines.filter((line) => !isChoice(line))]
    .flatMap((line) => {
      if (left <= 0) return [];
      const shown = cut(line, Math.max(20, left));
      left -= costOf(shown);
      return [shown];
    })
    .join('\n');
}

function write(screen: CopilotScreen, asked: ReadonlySet<string>, { alike, text, label }: Step): string {
  const lines = sorts(screen.controls, asked).flatMap((some) => {
    const [first] = some;
    if (!first) return [];
    const only = first.risk === 'critical' ? ' ONLY A PERSON MAY PRESS IT.' : '';
    const more = some.length - alike;
    return [
      `# ${cut(first.describe, 120)}${only}`,
      ...some.slice(0, alike).map((control) => lineOf(control, label)),
      ...(more > 0 ? [`(${more} more like these are on the page.)`] : []),
    ];
  });
  return [
    FENCE.begin,
    `address: ${oneLine(screen.page)}, language: ${screen.language}`,
    'CONTROLS: name | kind | words on it | what it holds now',
    ...lines,
    'WORDS ON THE PAGE:',
    textOf(screen, text),
    FENCE.end,
  ].join('\n');
}

/**
 * The page for a model, never dearer than PAGE_COST. Of controls that are alike the first few are shown. Only a page with more
 * than about 60 different sorts is cut at its end, and says so.
 * "request": with marks in place of names, so that the row of [name 5] is shown even if it is the 80th.
 */
export function pageAsLines(screen: CopilotScreen, request = ''): string {
  const asked = marksIn(request);
  let page = '';
  for (const step of STEPS) {
    page = write(screen, asked, step);
    if (costOf(page) <= PAGE_COST) return page;
  }
  // So many different controls that one line of each is too much: the page is cut, and says so.
  const end = `\n(The page goes on.)\n${FENCE.end}`;
  const lines = page.split('\n');
  while (costOf(lines.join('\n')) + costOf(end) > PAGE_COST) lines.pop();
  return lines.join('\n') + end;
}
