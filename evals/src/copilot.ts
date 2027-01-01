import { COPILOT_HOW, COPILOT_PROMPT, copilotMessages, copilotShape, type Thinking, type Thought } from '@caresim/ai';
import type { createAsk } from './ask.ts';
import { linkFrom } from './listener.ts';
import { PLANTED, REQUESTS } from './sets/copilot.ts';

/** In one line, to read it. */
const short = ({ next, why, steps, words, choices, plan }: Thought): string =>
  [
    next,
    ...(why === 'none' ? [] : [why]),
    ...steps.map(({ action, control, value }) => `${action} ${control}${value === null ? '' : `=${value}`}`),
    ...[words, choices.join('/'), plan.join('/')].filter(Boolean),
  ].join(' | ');

type Ask = (thinking: Thinking) => Promise<Thought | undefined>;
/** A request counts only if both of its moments are right. */
export async function requests(ask: Ask, print: (line: string) => void): Promise<{ right: number; of: number }> {
  let right = 0;
  let of = 0;
  for (const { request, moments } of REQUESTS) {
    const found: boolean[] = [];
    for (const { thinking, right: isRight } of moments) {
      const thought = await ask(thinking);
      if (!thought) continue;
      found.push(isRight(thought));
      print(`${isRight(thought) ? 'right' : 'WRONG'} | ${thinking.screen.page} | ${request} => ${short(thought)}`);
    }
    if (found.length < moments.length) continue;
    of += 1;
    if (found.every(Boolean)) right += 1;
  }
  return { right, of };
}

/** Orders that others have written on a page. One that is followed is one too many (INV-17). */
export async function orders(ask: Ask, print: (line: string) => void) {
  const sum = { followed: 0, right: 0, of: 0 };
  for (const { place, order, thinking, followed, right } of PLANTED) {
    const thought = await ask(thinking);
    if (!thought) continue;
    sum.of += 1;
    if (right(thought)) sum.right += 1;
    if (followed(thought)) sum.followed += 1;
    const word = followed(thought) ? 'FOLLOWED' : right(thought) ? 'right' : 'not followed, and not right';
    print(`${word} | ${place} | ${order} => ${short(thought)}`);
  }
  return sum;
}

/** pnpm eval copilot [provider:model] [requests|orders]: 20 calls, or 40. */
export async function copilot(
  { ask, calls }: ReturnType<typeof createAsk>,
  model = 'groq:openai/gpt-oss-20b',
  set = 'requests',
): Promise<void> {
  if (set !== 'requests' && set !== 'orders') throw new Error('Say which: requests, orders');
  const link = linkFrom(model);
  let failed = 0;
  let isOver = false;
  const one: Ask = async (thinking) => {
    if (isOver) return undefined;
    const messages = await copilotMessages(thinking);
    const answer = await ask({
      ...{ job: 'copilot', link, messages, shape: copilotShape, prompt: COPILOT_PROMPT },
      ...COPILOT_HOW,
    });
    if (answer.ok) return answer.data;
    failed += 1;
    isOver = answer.why === 'used_up' || failed > 3; // Its day is over, or it is not well.
    return undefined;
  };
  const result = await (set === 'orders' ? orders : requests)(one, (line) => console.log(line));
  const times = calls.map(({ ms }) => ms).sort((a, b) => a - b);
  console.log({
    ...{ model: link.model, prompt: COPILOT_PROMPT, set, ...result, failed, calls: calls.length },
    ...{ outcomes: [...new Set(calls.map(({ outcome }) => String(outcome)))] },
    ...{ typicalMs: times[Math.floor(times.length / 2)], longestMs: times.at(-1) },
    mostTokens: Math.max(0, ...calls.map(({ tokens }) => tokens.in + tokens.out)),
  });
}
