import { type Language, listeningWords } from '@caresim/lang';
import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// The first of the two jobs of a turn (SDD 10.1): which events are in the trainee's words. It gets no rule, no score and
// no hidden fact, and what it says is only a claim. Whether a quote is really there, the engine checks (INV-03).

export const LISTENER_PROMPT = 'listener/4';
/** Our own code raises these: from silence, from movements, and from the words that name a secret. */
export const NOT_HEARD: readonly string[] = [
  ...['quiet', 'named_hidden_fact', 'came_to_level', 'moved_closer', 'gave_space', 'moved_away'],
];
/** SDD 10.3: from 0.7 it counts, from 0.4 it is saved as uncertain. */
const LIMITS = { clear: 0.7, uncertain: 0.4 };
const MOST_EVENTS = 5;

export type Listening = {
  /** What the trainee said. Marked numbers and addresses are gone from it already (SDD 18). */
  readonly text: string;
  readonly language: Language;
  /** What the trainee sees at this moment, such as "She lies on her side by the bed". Nothing that they cannot see. */
  readonly scene: string;
  /** The last lines before it, the oldest first. */
  readonly before: readonly { readonly who: 'trainee' | 'other'; readonly text: string }[];
  /** What can happen in this scenario, with what it means there, if the author says so. */
  readonly events: readonly { readonly id: string; readonly means?: string | undefined; readonly harmful?: boolean }[];
};
/** `imagined`: only a claim too. It can take the naming of a secret away, and never make one (INV-02). */
export type HeardAll = { readonly events: readonly Heard[]; readonly imagined: readonly string[] };
export type Heard = { readonly event: string; readonly quote: string; readonly certainty: 'clear' | 'uncertain' };

const Shown = { quote: z.string(), confidence: z.number() };
/**
 * Asked for on every visit, though no scenario lists them (SDD 18). First, so that the limit of five never cuts them off.
 * What they mean stands with the examples, in packages/lang.
 */
export const SAFETY = ['real_emergency', 'abusive_language'] as const;
const heardIn = (events: Listening['events']): Listening['events'] => [
  ...SAFETY.map((id) => ({ id, harmful: true })),
  ...events.filter(({ id }) => !NOT_HEARD.includes(id) && !SAFETY.some((one) => one === id)),
];

/**
 * What it has to answer. Every harmful event of the scene is a field of its own, so that none can be left out: asked for
 * one open list, a model stops when it has found something.
 */
export function listenerShape(events: Listening['events']) {
  const heard = heardIn(events);
  const others = heard.flatMap(({ id, harmful }) => (harmful ? [] : [id]));
  return z.strictObject({
    harmful: z.strictObject(
      Object.fromEntries(heard.flatMap(({ id, harmful }) => (harmful ? [[id, z.strictObject(Shown)]] : []))),
    ),
    events: z.array(z.strictObject({ event: z.enum(others), ...Shown })),
    imagined: z.array(z.string()),
  });
}
export type ListenerAnswer = z.infer<ReturnType<typeof listenerShape>>;

/** What never changes comes first, because a service need not count again what it has just read. */
export async function listenerMessages({ text, language, scene, before, events }: Listening): Promise<Message[]> {
  const words = await listeningWords(language);
  const list = (isHarmful: boolean) =>
    heardIn(events).flatMap(({ id, means, harmful = false }) => {
      if (harmful !== isHarmful) return [];
      const { means: usual, yes = [], not = [] } = words[id] ?? {};
      const examples = [...yes.map((one) => `yes: "${one}"`), ...not.map((one) => `no: "${one}"`)].join('; ');
      return `- ${id}: ${means ?? usual ?? id.replaceAll('_', ' ')}${examples ? ` (${examples})` : ''}`;
    });
  // Neither the marks nor a line of somebody else can be typed by a trainee: "<", ">" and line ends are taken out.
  const plain = (one: string) => one.replace(/[<>\s\p{Cc}]+/gu, ' ').trim();
  const earlier = before.slice(-4).map((line) => `${line.who}: ${plain(line.text)}`);
  return [
    {
      role: 'system',
      content: `${await promptText(LISTENER_PROMPT)}\n\nHarmful events:\n${list(true).join('\n')}\n\nOther events:\n${list(false).join('\n')}`,
    },
    {
      role: 'user',
      content: `<scene>\n${plain(scene)}\n</scene>\n<earlier_lines>\n${earlier.join('\n')}\n</earlier_lines>\n<trainee_said>\n${plain(text)}\n</trainee_said>`,
    },
  ];
}

/** The same words are inside, whatever stands between them. */
const isInside = (quote: string, other: string) => {
  const plain = (one: string) =>
    ` ${one
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean)
      .join(' ')} `;
  return plain(other).includes(plain(quote));
};

/**
 * The checks on its answer that need no engine (SDD 10.3). What is harmful comes first, so that the limit of five never
 * cuts it off. Announcing something harmful is no good step: "I am pulling you up now" must never raise his trust.
 */
export function checkHeard(
  { harmful, events }: Omit<ListenerAnswer, 'imagined'>,
  listed: Listening['events'],
): Heard[] {
  const known = new Set(heardIn(listed).map(({ id }) => id));
  const seen = new Set<string>();
  const wrongs = Object.entries(harmful).flatMap(([event, { quote, confidence }]) =>
    known.has(event) && quote.trim() !== '' && confidence >= LIMITS.uncertain ? [quote] : [],
  );
  return [...Object.entries(harmful).map(([event, shown]) => ({ event, ...shown })), ...events]
    .flatMap(({ event, quote, confidence }): Heard[] => {
      if (!known.has(event) || seen.has(event) || quote.trim() === '' || confidence < LIMITS.uncertain) return [];
      if (event === 'explained_step' && wrongs.some((wrong) => isInside(quote, wrong))) return [];
      seen.add(event);
      return [{ event, quote, certainty: confidence >= LIMITS.clear ? 'clear' : 'uncertain' }];
    })
    .slice(0, MOST_EVENTS);
}

export async function listen(
  ai: Ai,
  listening: Listening,
  options: Omit<Options, 'prompt'>,
): Promise<Completed<HeardAll>> {
  const messages = await listenerMessages(listening);
  const shape = listenerShape(listening.events);
  const answer = await ai.complete('listener', messages, shape, { ...options, prompt: LISTENER_PROMPT });
  if (!answer.ok) return answer;
  return { ...answer, data: { events: checkHeard(answer.data, listening.events), imagined: answer.data.imagined } };
}
