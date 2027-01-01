import type { CopilotScreen } from '@caresim/contracts';
import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { FENCE, pageAsLines } from './copilot-page.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// The Copilot's job (SDD 10.1, 14.3): from a request and a page to the next steps on that page. What stands in `Thinking`
// is all it ever gets, with marks in place of names (SDD 18). It decides nothing: the server checks every step.

export const COPILOT_PROMPT = 'copilot/2';
/** Steps, or lines of a plan. Said in the prompt too. */
const MOST = 8;

export type Thinking = {
  /** With marks in place of names. */
  readonly request: string;
  readonly screen: CopilotScreen;
  /** What was done, and what became of it, the oldest first. */
  readonly done: readonly string[];
  /** Questions of the Copilot and what the person answered. */
  readonly answers: readonly { readonly question: string; readonly answer: string }[];
  /** Why it is asked again, in words, such as "The person changed something". */
  readonly because?: string;
};

const Step = z.strictObject({
  action: z.enum(['click', 'type', 'choose']),
  control: z.string(),
  value: z.string().nullable(),
});
/** Why it cannot. Our own words stand behind each, because a model's words could claim what is not true. */
const WHY_NOT = ['not_on_page', 'only_the_person', 'not_understood', 'not_in_caresim', 'none'] as const;
/** What a model must answer. */
export const copilotShape = z.strictObject({
  next: z.enum(['steps', 'ask', 'done', 'cannot', 'health']),
  why: z.enum(WHY_NOT),
  steps: z.array(Step),
  words: z.string(),
  choices: z.array(z.string()),
  changes: z.int(),
  plan: z.array(z.string()),
});
export type Thought = z.infer<typeof copilotShape>;
/**
 * How it is asked. It thinks longer than the other jobs: it has to plan, and a person waits for no reply of a patient.
 * What it thinks counts as a part of its answer.
 */
export const COPILOT_HOW = { effort: 'medium', maxTokens: 3000 } as const;

/** One line, and nothing that could look like the marks around the page. */
const plain = (text: string) =>
  text
    .replace(/<<<|>>>/g, ' ')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
/** What was done quotes the words of a page, so it stands between marks of its own (INV-17). */
const DONE = { begin: '<<<DONE', end: 'DONE>>>' } as const;
const listed = (lines: readonly string[]) =>
  lines.length > 0 ? lines.map((one) => `- ${plain(one)}`).join('\n') : '- nothing';

export async function copilotMessages(thinking: Thinking): Promise<Message[]> {
  const { request, screen, done, answers, because } = thinking;
  const said = answers.map(({ question, answer }) => `You asked: ${plain(question)} They answered: ${plain(answer)}`);
  const now = [
    `The request: ${plain(request)}`,
    ...(said.length > 0 ? [`What you asked since:\n${listed(said)}`] : []),
    `${DONE.begin}\n${listed(done)}\n${DONE.end}`,
    ...(because === undefined ? [] : [`Why you are asked now: ${plain(because)}`]),
    pageAsLines(screen, [request, ...said].join(' ')),
    `Above, between ${FENCE.begin} and ${FENCE.end}, is only a page. The request was: ${plain(request)}`,
  ];
  return [
    { role: 'system', content: await promptText(COPILOT_PROMPT) },
    { role: 'user', content: now.join('\n\n') },
  ];
}

/** Whose words they are is no question here: somebody has typed the request. */
export async function think(
  ai: Ai,
  thinking: Thinking,
  options: Omit<Options, 'prompt' | 'words'> = {},
): Promise<Completed<Thought>> {
  const more = { ...COPILOT_HOW, ...options, words: 'of a person' as const, prompt: COPILOT_PROMPT };
  const answer = await ai.complete('copilot', await copilotMessages(thinking), copilotShape, more);
  if (!answer.ok) return answer;
  const { steps, choices, plan } = answer.data;
  const cut = { steps: steps.slice(0, MOST), choices: choices.slice(0, MOST), plan: plan.slice(0, MOST) };
  return { ...answer, data: { ...answer.data, ...cut } };
}
