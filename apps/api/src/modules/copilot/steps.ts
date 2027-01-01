import type { CopilotScreen } from '@caresim/contracts';

// What happens next in a run of the Copilot (SDD 14.3). No model and no database here: a model may name several steps for
// the page it sees, and this decides, one at a time, whether each may still go out on the page as it is now.

type Control = CopilotScreen['controls'][number];
/** "to": in words, as something still to do. */
export type Kept = {
  readonly action: 'click' | 'type' | 'choose';
  readonly controlId: string;
  readonly value?: string;
  readonly to?: string;
};

/** "25 steps per task, 2 failed tries per step, 3 minutes in total" (SDD 14.3). Calls: a free day has 100 for everybody. */
export const LIMITS_OF_A_RUN = { steps: 25, fails: 2, ms: 3 * 60_000, calls: 8 } as const;
/** From one call of the model. */
export const MOST_KEPT = 8;
/** "For tasks with more than two changes, the Copilot shows a short plan first." */
export const CHANGES_WITHOUT_PLAN = 2;

export type Progress = {
  /** How many steps went out. The next one has this number and one more. */
  readonly n: number;
  readonly calls: number;
  /** How often in a row a step did not work. */
  readonly fails: number;
  readonly startedAt: Date;
  /** What the model has named and what has not gone out yet, and the address it was made for. */
  readonly kept: readonly Kept[];
  readonly page: string;
};
/** How the last step ended in the browser. Nothing: this is the first look. */
export type Result = { readonly ok: boolean; readonly why?: string | undefined };

type Refusal = 'gone' | 'off' | 'critical' | 'not_for_this' | 'theirs';
export type Move =
  | { readonly do: 'step'; readonly step: Kept; readonly rest: readonly Kept[]; readonly fails: number }
  /** A person has to press it. */
  | { readonly do: 'handover'; readonly control: Control }
  | {
      readonly do: 'think';
      readonly because: 'begin' | 'done_here' | 'failed' | 'changed' | Refusal;
      readonly fails: number;
    }
  | { readonly do: 'stop'; readonly because: 'steps' | 'time' | 'calls' | 'fails' };

/** Where new people are named. A model would have to make the names up, or send those that nobody here knows. */
const NEW_NAMES = 'invite.names';
const FITS: Readonly<Record<Kept['action'], readonly Control['kind'][]>> = {
  // A choice without a list of its own, such as a tab, is pressed.
  click: ['button', 'link', 'list_item', 'choice', 'switch'],
  type: ['text'],
  choose: ['choice', 'switch', 'date'],
};

/** Whether a step may go out now. The browser asks the same again at the moment of the touch: two locks (SDD 14.5). */
export function checkStep(step: Kept, controls: readonly Control[]): 'ok' | Refusal {
  const found = controls.filter(({ id }) => id === step.controlId);
  // Told apart first: a critical control is refused even if everything else about the step is wrong too.
  if (found.some(({ risk }) => risk === 'critical')) return 'critical';
  const [control, twin] = found;
  if (!control || twin) return 'gone';
  if (control.state.disabled) return 'off';
  if (step.action === 'type' && control.id === NEW_NAMES) return 'theirs';
  if (!FITS[step.action].includes(control.kind)) return 'not_for_this';
  return (step.value === undefined) === (step.action === 'click') ? 'ok' : 'not_for_this';
}

/**
 * The next move. The kept steps are thrown away as soon as the page is not the one they were made for, something failed,
 * or the person changed anything: then the model looks at the page anew.
 */
export function nextMove(progress: Progress, screen: CopilotScreen, result: Result | undefined, now: Date): Move {
  const { n, calls, startedAt, kept, page } = progress;
  if (now.getTime() - startedAt.getTime() >= LIMITS_OF_A_RUN.ms) return { do: 'stop', because: 'time' };
  const isChanged = result?.why === 'page_changed';
  // What the person has changed is no failure of the step.
  const fails = result === undefined || result.ok ? 0 : progress.fails + (isChanged ? 0 : 1);
  if (fails >= LIMITS_OF_A_RUN.fails) return { do: 'stop', because: 'fails' };

  const think = (because: (Move & { do: 'think' })['because']): Move =>
    calls >= LIMITS_OF_A_RUN.calls ? { do: 'stop', because: 'calls' } : { do: 'think', because, fails };
  if (result === undefined) return think('begin');
  if (isChanged) return think('changed');
  if (!result.ok) return think('failed');
  const [step, ...rest] = kept;
  if (!step || page !== screen.page) return think('done_here');

  const verdict = checkStep(step, screen.controls);
  const control = screen.controls.find(({ id }) => id === step.controlId);
  if (verdict === 'critical' && control) return { do: 'handover', control };
  if (verdict !== 'ok') return think(verdict);
  if (n >= LIMITS_OF_A_RUN.steps) return { do: 'stop', because: 'steps' };
  return { do: 'step', step, rest, fails };
}

/** How many of these steps change something. The page itself says which controls do. */
export const changesIn = (steps: readonly Kept[], controls: readonly Control[]): number =>
  steps.filter(({ controlId }) => controls.some(({ id, risk }) => id === controlId && risk !== 'safe')).length;
