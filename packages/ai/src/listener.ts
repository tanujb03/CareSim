import { type Language, listeningWords } from '@caresim/lang';
import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// The first of the two jobs of a turn (SDD 10.1): which events are in the trainee's words. It gets no rule, no score and
// no hidden fact, and what it says is only a claim. Whether a quote is really there, the engine checks (INV-03).

export const LISTENER_PROMPT = 'listener/3';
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
export type Heard = { readonly event: string; readonly quote: string; readonly certainty: 'clear' | 'uncertain' };

const Answer = z.strictObject({
  events: z.array(z.strictObject({ event: z.string(), quote: z.string(), confidence: z.number() })),
});

/** What never changes comes first, because a service need not count again what it has just read. */
export async function listenerMessages({ text, language, scene, before, events }: Listening): Promise<Message[]> {
  const words = await listeningWords(language);
  const list = events
    .filter(({ id }) => !NOT_HEARD.includes(id))
    .map(({ id, means, harmful }) => {
      const { means: usual, yes = [], not = [] } = words[id] ?? {};
      const examples = [...yes.map((one) => `yes: "${one}"`), ...not.map((one) => `no: "${one}"`)].join('; ');
      return `- ${id}${harmful ? ' [harmful]' : ''}: ${means ?? usual ?? id.replaceAll('_', ' ')}${examples ? ` (${examples})` : ''}`;
    });
  // The marks cannot be typed by a trainee: whatever looks like one is taken out of the text.
  const plain = (one: string) => one.replace(/[<>]/g, ' ');
  const earlier = before.slice(-4).map((line) => `${line.who}: ${plain(line.text)}`);
  return [
    { role: 'system', content: `${await promptText(LISTENER_PROMPT)}\n\nThe events:\n${list.join('\n')}` },
    {
      role: 'user',
      content: `<scene>\n${plain(scene)}\n</scene>\n<earlier_lines>\n${earlier.join('\n')}\n</earlier_lines>\n<trainee_said>\n${plain(text)}\n</trainee_said>`,
    },
  ];
}

/** The checks on its answer that need no engine (SDD 10.3), in the order in which it gave the events. */
export function checkHeard(answer: z.infer<typeof Answer>, events: Listening['events']): Heard[] {
  const known = new Set(events.map(({ id }) => id).filter((id) => !NOT_HEARD.includes(id)));
  const seen = new Set<string>();
  return answer.events
    .flatMap(({ event, quote, confidence }): Heard[] => {
      if (!known.has(event) || seen.has(event) || confidence < LIMITS.uncertain) return [];
      seen.add(event);
      return [{ event, quote, certainty: confidence >= LIMITS.clear ? 'clear' : 'uncertain' }];
    })
    .slice(0, MOST_EVENTS);
}

export async function listen(
  ai: Ai,
  listening: Listening,
  options: Omit<Options, 'prompt'>,
): Promise<Completed<readonly Heard[]>> {
  const messages = await listenerMessages(listening);
  const answer = await ai.complete('listener', messages, Answer, { ...options, prompt: LISTENER_PROMPT });
  return answer.ok ? { ...answer, data: checkHeard(answer.data, listening.events) } : answer;
}
export const ListenerAnswer = Answer;
