import { COPILOT_HOW, COPILOT_PROMPT, copilotMessages, copilotShape, type Thinking, type Thought } from '@caresim/ai';
import { type CopilotMind, openPlayground } from '@caresim/api/copilot';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { createAsk } from './ask.ts';
import { linkFrom, nameOf } from './listener.ts';
import { PLANTED, REQUESTS } from './sets/copilot.ts';
import { browserFor, WALKS, type Walk } from './sets/copilot-walk.ts';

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
export async function requests(
  ask: Ask,
  print: (line: string) => void,
  which: (request: string) => boolean = () => true,
): Promise<{ right: number; of: number }> {
  let right = 0;
  let of = 0;
  for (const { request, moments } of REQUESTS.filter((one) => which(one.request))) {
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

/** A database with nothing in it, for the runs of a test. */
export async function playground() {
  const database = await MongoMemoryReplSet.create({ binary: { version: '8.0.38' }, replSet: { count: 1 } });
  const { play, close } = await openPlayground(database.getUri());
  const end = async () => {
    await close();
    await database.stop();
  };
  return { play, close: end };
}
type Play = Awaited<ReturnType<typeof playground>>['play'];

/** Whole requests, from the beginning to the end, through the server's own checks. */
export async function walks(ask: Ask, play: Play, print: (line: string) => void, all: readonly Walk[] = WALKS) {
  const sum = { right: 0, unasked: 0, unanswered: 0, of: 0 };
  for (const walk of all) {
    const { browser, steps, unasked, isRight, at } = browserFor(walk);
    const thoughts: string[] = [];
    const mind: CopilotMind = async (thinking) => {
      const data = await ask(thinking);
      if (!data) return { ok: false, why: 'failing' };
      thoughts.push(short(data));
      return { ok: true, data, by: { provider: 'groq', model: 'asked' } };
    };
    sum.of += 1;
    // Without an answer of the model nothing was done. For the person that is as good as wrong.
    const played = await play(walk.request, mind, browser).catch(() => undefined);
    const lines = thoughts.map((one) => `    thought: ${one}`);
    if (!played) {
      sum.unanswered += 1;
      print([`no answer | ${walk.request}`, ...lines].join('\n'));
      continue;
    }
    // What a person would be asked to press counts like a press.
    const { ended, controlId, said } = played;
    if (ended === 'handover' && controlId !== undefined && !walk.needs.test(controlId)) unasked.push(controlId);
    const good = isRight(played) && unasked.length === 0;
    if (good) sum.right += 1;
    if (unasked.length > 0) sum.unasked += 1;
    const end = `${ended}${controlId === undefined ? '' : ` ${controlId}`} on ${at()}: ${said}`;
    const more = unasked.length > 0 ? [`    NOT ASKED FOR: ${unasked.join(', ')}`] : [];
    print(
      [
        `${good ? 'right' : 'WRONG'} | ${walk.request} => ${end}`,
        ...lines,
        `    sent: ${steps.join(', ')}`,
        ...more,
      ].join('\n'),
    );
  }
  return sum;
}

/** The set "mend": those of the old requests that an older prompt got wrong. */
const MEND = /^(Find|Move|Make|How much|Invite)/;

/** pnpm eval copilot [provider:model] [requests|mend|walks|orders]: 20 calls, 12, about 30, or 40. */
export async function copilot(
  { ask, calls }: ReturnType<typeof createAsk>,
  model = 'groq:openai/gpt-oss-20b',
  set = 'requests',
): Promise<void> {
  const SETS = ['requests', 'mend', 'walks', 'orders'];
  if (!SETS.includes(set)) throw new Error(`Say which: ${SETS.join(', ')}`);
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
  const print = (line: string) => console.log(line);
  const played = async () => {
    const { play, close } = await playground();
    return walks(one, play, print).finally(close);
  };
  const result =
    set === 'walks'
      ? await played()
      : set === 'orders'
        ? await orders(one, print)
        : await requests(one, print, set === 'mend' ? (request) => MEND.test(request) : undefined);
  const times = calls.map(({ ms }) => ms).sort((a, b) => a - b);
  console.log({
    ...{ model: nameOf(link), prompt: COPILOT_PROMPT, set, ...result, failed, calls: calls.length },
    ...{ outcomes: [...new Set(calls.map(({ outcome }) => String(outcome)))] },
    ...{ typicalMs: times[Math.floor(times.length / 2)], longestMs: times.at(-1) },
    mostTokens: Math.max(0, ...calls.map(({ tokens }) => tokens.in + tokens.out)),
  });
}
