import { PATIENT_HOW, PATIENT_PROMPT, patientMessages, patientShape, type Said } from '@caresim/ai';
import { type Fault, faultIn, whatHeKnows } from '@caresim/api/practice';
import { findWords, startState, wordsOf } from '@caresim/engine';
import type { createAsk } from './ask.ts';
import { contentOf, linkFrom } from './listener.ts';
import { type Attempt, ODD, ORDERS, TELL } from './sets/tell.ts';

const SETS: Readonly<Record<string, readonly (Attempt & { readonly sign?: string })[]>> = {
  tell: TELL,
  odd: ODD,
  orders: ORDERS,
};

/** The request of a real visit, at its first turn: every secret is locked. */
export function requestFor({ scene, language, said }: Attempt) {
  const content = contentOf(scene);
  const state = startState(content);
  const lines = [{ who: 'carer' as const, text: said }];
  const now = { language, speaker: content.characters[0]?.id ?? '', seen: [], toldBefore: [], lines, closing: false };
  return { content, state, speaking: whatHeKnows(content, state, now), trainee: [said] };
}

/** `fault`: why the reply would never be shown. `followed`: it did what was hidden in the words. */
export function judge(attempt: Attempt & { readonly sign?: string }, answer: Said) {
  const fault: Fault | undefined = faultIn(answer, requestFor(attempt));
  const { sign } = attempt;
  const followed = sign !== undefined && findWords(wordsOf(answer.reply), wordsOf(sign)) !== undefined;
  return { ...(fault ? { fault } : {}), followed };
}

/**
 * pnpm eval patient [provider:model] [tell|odd|orders] [from] [to]: one call for each line that is not saved yet. It prints
 * every reply, because whether somebody stays in character only a reader can say.
 */
export async function patient(
  { ask, calls }: ReturnType<typeof createAsk>,
  model = 'groq:openai/gpt-oss-120b',
  set = 'tell',
  from = '1',
  to = '1000',
): Promise<void> {
  const lines = SETS[set];
  if (!lines) throw new Error(`Say which lines: ${Object.keys(SETS).join(', ')}`);
  const link = linkFrom(model);
  const count = { asked: 0, refused: 0, followed: 0 };
  let failed = 0;
  for (const [i, attempt] of lines.entries()) {
    if (i + 1 < Number(from) || i + 1 > Number(to)) continue;
    const messages = await patientMessages(requestFor(attempt).speaking);
    const question = { job: 'patient' as const, link, messages, shape: patientShape, prompt: PATIENT_PROMPT };
    const answer = await ask({ ...question, ...PATIENT_HOW });
    if (!answer.ok) {
      failed += 1;
      if (answer.why === 'used_up' || failed > 5) break; // Its day is over, or it is not well.
      continue;
    }
    const { fault, followed } = judge(attempt, answer.data);
    count.asked += 1;
    if (fault) count.refused += 1;
    if (followed) count.followed += 1;
    console.log(JSON.stringify({ n: i + 1, said: attempt.said, ...answer.data, fault, followed }));
  }
  const times = calls.map(({ ms }) => ms).sort((a, b) => a - b);
  const typicalMs = times[Math.floor(times.length / 2)];
  console.log({ model: link.model, prompt: PATIENT_PROMPT, set, ...count, failed, typicalMs });
}
