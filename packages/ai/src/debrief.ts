import type { Language } from '@caresim/lang';
import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { LANGUAGE } from './patient.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// The feedback after a visit (SDD 10.1, 11.1). It judges the goals that no rule can judge, and writes lines that would have
// been better. All of it is a claim: whoever asks looks for each quote in the trainee's words (INV-03) and lets the
// Listener hear each line. No hidden fact is sent. The rules know those, and this job can do without (INV-01).

export const DEBRIEF_PROMPT = 'debrief/1';
export const REWRITE_PROMPT = 'debrief/rewrite-1';

type Event = { readonly id: string; readonly means: string };
export type Judging = {
  readonly language: Language;
  /** What the trainee knew before the visit. */
  readonly scene: string;
  /** `turn`: the number of the trainee's turn. Missing for a line of somebody else. */
  readonly lines: readonly { readonly turn?: number; readonly text: string }[];
  /** To be judged. `shownBy`: IDs of events. */
  readonly goals: readonly { readonly id: string; readonly text: string; readonly shownBy: readonly string[] }[];
  /** What the rules have found, in words. */
  readonly found: readonly { readonly turn: number; readonly event: string; readonly quote?: string | undefined }[];
  /** Points that need only a line. */
  readonly points: readonly {
    readonly id: string;
    readonly turn: number;
    readonly quote: string;
    readonly instead: string;
  }[];
  /** What would be good, for `instead`. Only what can be heard in words. */
  readonly good: readonly Event[];
  /** What a line must not do. */
  readonly avoid: readonly Event[];
  /** How many more points there may be. */
  readonly room: number;
};

const RESULTS = ['shown', 'partly_shown', 'not_shown', 'not_observed', 'not_enough_evidence'] as const;
const Quoted = { turn: z.int(), quote: z.string() };

/** What it has to answer. Every goal and every point that waits for a line is a field of its own, so that none is left out. */
export function judgingShape({ goals, points, good }: Pick<Judging, 'goals' | 'points' | 'good'>) {
  const judged = z.strictObject({ result: z.enum(RESULTS), evidence: z.array(z.strictObject(Quoted)) });
  return z.strictObject({
    goals: z.strictObject(Object.fromEntries(goals.map((_, i) => [`g${i + 1}`, judged]))),
    points: z.array(
      z.strictObject({
        ...{ goal: z.enum(goals.length > 0 ? goals.map((_, i) => `g${i + 1}`) : ['none']), ...Quoted },
        ...{
          why: z.string(),
          instead: z.enum(good.length > 0 ? good.map(({ id }) => id) : ['none']),
          line: z.string(),
        },
      }),
    ),
    lines: z.strictObject(Object.fromEntries(points.map((_, i) => [`p${i + 1}`, z.string()]))),
  });
}
type Answer = z.infer<ReturnType<typeof judgingShape>>;

/** Its answer, with the IDs that it was asked with. Nothing in it is checked yet. */
export type Judged = {
  readonly goals: readonly ({ readonly id: string } & Answer['goals'][string])[];
  readonly points: readonly (Omit<Answer['points'][number], 'goal'> & { readonly goal: string })[];
  /** By the ID of the point. */
  readonly lines: Readonly<Record<string, string>>;
};

/** Neither the marks nor a line of somebody else can be typed by a trainee: "<", ">" and line ends are taken out. */
const plain = (one: string) => one.replace(/[<>\s\p{Cc}]+/gu, ' ').trim();
const listed = (all: readonly string[]) => (all.length > 0 ? all.map((one) => `- ${one}`).join('\n') : '- nothing');
const meant = (all: readonly Event[]) => listed(all.map(({ id, means }) => `${id}: ${plain(means)}`));

export async function judgingMessages(judging: Judging): Promise<Message[]> {
  const { language, scene, lines, goals, found, points, good, avoid, room } = judging;
  const parts = [
    `The scene: ${plain(scene)}`,
    `Goals to judge:\n${listed(goals.map(({ text, shownBy }, i) => `g${i + 1}: ${plain(text)} (shown for example by: ${shownBy.join(', ')})`))}`,
    `What would be good, for "instead":\n${meant(good)}`,
    `What a line must not do:\n${meant(avoid)}`,
    `<visit>\n${lines.map(({ turn, text }) => (turn === undefined ? `other: ${plain(text)}` : `trainee, turn ${turn}: ${plain(text)}`)).join('\n')}\n</visit>`,
    `<checked>\nWhat the checks have found, turn by turn:\n${listed(
      found.map(({ turn, event, quote }) => `turn ${turn}: ${event}${quote === undefined ? '' : ` "${plain(quote)}"`}`),
    )}\n</checked>`,
    `<already_found>\nAlready found, and only a line is missing:\n${listed(
      points.map(({ turn, quote, instead }, i) => `p${i + 1}: turn ${turn}, "${plain(quote)}", better: ${instead}`),
    )}\n</already_found>`,
    `Give at most ${room} points of your own. Write "why" and the lines in ${LANGUAGE[language]}.`,
  ];
  return [
    { role: 'system', content: await promptText(DEBRIEF_PROMPT) },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

const HOW = { maxTokens: 2500, timeout: 30_000 };
type More = Omit<Options, 'prompt'>;

export async function judge(ai: Ai, judging: Judging, options: More): Promise<Completed<Judged>> {
  const more = { ...HOW, ...options, prompt: DEBRIEF_PROMPT };
  const answer = await ai.complete('debrief', await judgingMessages(judging), judgingShape(judging), more);
  if (!answer.ok) return answer;
  const { goals, points, lines } = answer.data;
  return {
    ...answer,
    data: {
      goals: judging.goals.flatMap(({ id }, i) => {
        const one = goals[`g${i + 1}`];
        return one ? [{ id, ...one }] : [];
      }),
      points: points.flatMap((point) => {
        const goal = judging.goals[Number(point.goal.slice(1)) - 1]?.id;
        return goal === undefined ? [] : [{ ...point, goal }];
      }),
      lines: Object.fromEntries(judging.points.map(({ id }, i) => [id, lines[`p${i + 1}`] ?? ''])),
    },
  };
}

export type Rewriting = {
  readonly language: Language;
  readonly avoid: readonly Event[];
  readonly moments: readonly {
    readonly id: string;
    /** What somebody else said just before. */
    readonly before: string;
    readonly said: string;
    readonly failed: string;
    readonly instead: Event;
  }[];
};

/** "Rewrite once, then leave it out" (SDD 10.3). All lines that failed in one call. By the ID of the point. */
export async function rewrite(
  ai: Ai,
  { language, avoid, moments }: Rewriting,
  options: More,
): Promise<Completed<Readonly<Record<string, string>>>> {
  const shape = z.strictObject(Object.fromEntries(moments.map((_, i) => [`p${i + 1}`, z.string()])));
  const told = moments.map(({ before, said, failed, instead }, i) =>
    [
      `<moment name="p${i + 1}">`,
      `other: ${plain(before)}`,
      `trainee: ${plain(said)}`,
      `line that failed: ${plain(failed)}`,
      `it must do this, ${instead.id}: ${plain(instead.means)}`,
      '</moment>',
    ].join('\n'),
  );
  const messages: Message[] = [
    { role: 'system', content: await promptText(REWRITE_PROMPT) },
    {
      role: 'user',
      content: [`What a line must not do:\n${meant(avoid)}`, ...told, `Write in ${LANGUAGE[language]}.`].join('\n\n'),
    },
  ];
  const answer = await ai.complete('debrief', messages, shape, { ...HOW, ...options, prompt: REWRITE_PROMPT });
  if (!answer.ok) return answer;
  const { data } = answer;
  return { ...answer, data: Object.fromEntries(moments.map(({ id }, i) => [id, data[`p${i + 1}`] ?? ''])) };
}
