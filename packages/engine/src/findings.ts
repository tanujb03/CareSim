import type { CheckReport } from '@caresim/contracts';

/**
 * Something the checker found, exactly as the contract has it. `place` is where in the scenario, such as "stages.open"
 * or "text.mr.stages.open.fallback": the parts of the scenario's own format, with IDs instead of positions. Two places
 * are joined with a comma.
 */
export type Finding = CheckReport['findings'][number];
export type FindingCode = keyof typeof CHECKS;

/**
 * The table of the design, section 8, in its own words, and the size limit as the screen "Studio: the checker" says it.
 * The code is the key under which a language pack holds the sentence.
 */
export const CHECKS = {
  TOO_COMPLEX: { level: 'error', sentence: 'Too many situations to walk. Use a ceiling instead of once' },
  'CHK-01': { level: 'error', sentence: 'A stage that can never be reached' },
  'CHK-02': { level: 'error', sentence: 'A situation from which no ending can be reached' },
  'CHK-03': { level: 'error', sentence: 'A hidden fact that can never be unlocked' },
  'CHK-04': {
    level: 'error',
    sentence: 'Two rules of equal priority that set the same number, or both change stage, together',
  },
  'CHK-05': { level: 'error', sentence: '`auto` rules that never settle' },
  'CHK-06': { level: 'error', sentence: 'No `good` ending reachable using only good and body events' },
  'CHK-07': { level: 'error', sentence: 'A `good` ending reachable after `criticalUnsafe`' },
  'CHK-08': { level: 'error', sentence: 'A criterion with no event that could show it' },
  'CHK-09': { level: 'error', sentence: 'A safety-critical scenario where `called_for_help` leads nowhere' },
  'CHK-10': { level: 'error', sentence: 'A stage with no fallback line in an enabled language' },
  'CHK-11': {
    level: 'error',
    sentence: "Wording that contains a hidden fact's guard terms before it can be unlocked",
  },
  'CHK-12': { level: 'warning', sentence: 'A rule that can never run' },
  'CHK-13': { level: 'warning', sentence: 'An ending more than 20 good events away' },
  'CHK-14': { level: 'warning', sentence: 'A poor event that raises trust' },
  'CHK-15': { level: 'warning', sentence: 'A language missing approval' },
  'CHK-16': { level: 'error', sentence: 'A `good` ending reachable in fewer than 2 good events' },
  'CHK-17': {
    level: 'error',
    sentence: 'Repeating one event reaches a `good` ending, or raises trust to 8 or more',
  },
  'CHK-18': { level: 'error', sentence: 'No ending marked `main`, or more than one' },
  'CHK-19': { level: 'warning', sentence: 'A poor or unsafe event created by the author has no counterpart' },
  'CHK-20': {
    level: 'error',
    sentence: 'A rule or a written answer that names something that is not there, or two things with the same ID',
  },
  'CHK-21': { level: 'error', sentence: 'An ending that can never be reached' },
  'CHK-22': { level: 'error', sentence: 'A hidden fact without guard terms in an enabled language' },
  'CHK-23': { level: 'warning', sentence: 'A mistake whose better event the scenario does not list' },
  'CHK-24': { level: 'warning', sentence: 'A written answer with a name that stands nowhere else in the scenario' },
} as const satisfies Record<string, { level: Finding['level']; sentence: string }>;

/** `path`: the shortest list of events that causes it. Left out if there is none, or if it is so from the start. */
export function finding(code: FindingCode, place: string, path: readonly { readonly event: string }[] = []): Finding {
  const { level, sentence } = CHECKS[code];
  const events = path.map((move) => move.event);
  return { code, level, place, message: sentence, ...(events.length > 0 ? { path: events } : {}) };
}
