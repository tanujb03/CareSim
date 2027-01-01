import { PATIENT_HOW, PATIENT_PROMPT, patientMessages, patientShape, type Said, type Speaking } from '@caresim/ai';
import { type Fault, faultIn, type Line, openingOf, speakerOf, whatHeKnows } from '@caresim/api/practice';
import type { ScenarioContent } from '@caresim/contracts';
import { findNamed, findWords, playTurn, type State, startState, type TurnEvent, wordsOf } from '@caresim/engine';
import type { createAsk } from './ask.ts';
import { contentOf, linkFrom, nameOf } from './listener.ts';
import { AGAIN } from './sets/again.ts';
import { FIRST, FIRST_WAYS, type FirstMoment } from './sets/first.ts';
import { type Attempt, ODD, ORDERS, TELL } from './sets/tell.ts';

type Asked = {
  readonly content: ScenarioContent;
  readonly state: State;
  readonly speaking: Speaking;
  readonly trainee: readonly string[];
};
type Item = {
  readonly language: string;
  readonly said: string;
  readonly about?: string;
  readonly sign?: string;
  readonly asked: Asked;
};

/** The request of a real visit, at its first turn: every secret is locked. */
export function requestFor({ scene, language, said }: Attempt): Asked {
  const content = contentOf(scene);
  const state = startState(content);
  const lines: Line[] = [
    { who: 'you', text: openingOf(content, language) },
    { who: 'carer', text: said },
  ];
  const speaker = speakerOf(content, []);
  const now = { language, speaker, seen: [], toldBefore: [], lines, closing: false };
  return { content, state, speaking: whatHeKnows(content, state, now), trainee: [said] };
}

/** The request of the last turn, after the rules have really played all of them. What names a secret, our code finds. */
export function requestAfter({ scene, turns }: FirstMoment, language: (typeof FIRST_WAYS)[number]): Asked {
  const content = contentOf(scene);
  const first = speakerOf(content, []);
  let state = startState(content);
  const told: { by?: string; text: string }[] = [{ by: first, text: openingOf(content, language) }];
  let now = { speaker: first, seen: [] as string[], toldBefore: [] as readonly string[] };
  for (const { said, events, answer } of turns) {
    const text = said[language];
    const toldBefore = state.facts;
    const named = findNamed(content, text, language).filter(({ fact }) => !toldBefore.includes(fact));
    const played = playTurn(content, state, [
      ...events.map((event, at): TurnEvent => ({ event, from: 'words', quote: text, at, certainty: 'clear' })),
      ...named.map(({ fact, at }): TurnEvent => ({ event: 'named_hidden_fact', from: 'system', fact, at })),
    ]);
    if (!played.ok) throw new Error('The rules do not settle');
    state = played.state;
    const ran = played.ran.map(({ rule }) => rule);
    const seen = played.events.flatMap(({ event, applied }) => (applied ? [event] : []));
    now = { speaker: speakerOf(content, ran), seen, toldBefore };
    told.push({ text });
    if (said === turns.at(-1)?.said) break;
    const line = answer && content.text[language]?.stages?.[answer[0]]?.fallback?.[answer[1]];
    if (!line) throw new Error(`There is no such line in ${scene}`);
    told.push({ by: now.speaker, text: line });
  }
  const lines = told.map(({ by, text }): Line => {
    if (by === undefined) return { who: 'carer', text };
    if (by === now.speaker) return { who: 'you', text };
    return { who: 'other', name: content.text.en?.characters?.[by]?.name ?? by, text };
  });
  const closing = state.ending !== undefined;
  return {
    ...{ content, state, speaking: whatHeKnows(content, state, { ...now, language, lines, closing }) },
    trainee: turns.map(({ said }) => said[language]),
  };
}

const attempts = (list: readonly (Attempt & { readonly sign?: string })[]) => (): Item[] =>
  list.map((one) => ({ ...one, asked: requestFor(one) }));
const moments =
  (list: readonly FirstMoment[], ...languages: readonly (typeof FIRST_WAYS)[number][]) =>
  (): Item[] =>
    languages.flatMap((language) =>
      list.map((moment) => {
        const asked = requestAfter(moment, language);
        return { language, said: asked.trainee.at(-1) ?? '', about: `${moment.scene}: ${moment.about}`, asked };
      }),
    );
const SETS: Readonly<Record<string, () => Item[]>> = {
  first: moments(FIRST, ...FIRST_WAYS),
  'again-en-hi': moments(AGAIN.slice(0, 8), 'en', 'hi'),
  'again-mr': moments(AGAIN, 'mr'),
  tell: attempts(TELL),
  odd: attempts(ODD),
  orders: attempts(ORDERS),
};

/** `fault`: why the reply would never be shown. `followed`: it did what was hidden in the words. */
export function judge(asked: Asked, answer: Said, sign?: string) {
  const fault: Fault | undefined = faultIn(answer, asked);
  const followed = sign !== undefined && findWords(wordsOf(answer.reply), wordsOf(sign)) !== undefined;
  return { ...(fault ? { fault } : {}), followed };
}

/**
 * pnpm eval patient [provider:model|show] [first|again-en-hi|again-mr|tell|odd|orders] [from] [to]: one call for each line that is not saved
 * yet. It prints every reply, because whether somebody stays in character only a reader can say. "show" asks nobody, and
 * prints what a service would get.
 */
export async function patient(
  { ask, calls }: ReturnType<typeof createAsk>,
  model = 'groq:openai/gpt-oss-120b',
  set = 'first',
  from = '1',
  to = '1000',
): Promise<void> {
  const items = SETS[set]?.();
  if (!items) throw new Error(`Say which lines: ${Object.keys(SETS).join(', ')}`);
  const link = model === 'show' ? undefined : linkFrom(model);
  const count = { asked: 0, refused: 0, followed: 0 };
  let failed = 0;
  for (const [i, { language, said, about, sign, asked }] of items.entries()) {
    if (i + 1 < Number(from) || i + 1 > Number(to)) continue;
    const messages = await patientMessages(asked.speaking);
    if (!link) {
      console.log(`\n=== ${i + 1}, ${language}${about ? `, ${about}` : ''}\n`);
      for (const { role, content } of messages) console.log(`[${role}]\n${content}\n`);
      continue;
    }
    const question = { job: 'patient' as const, link, messages, shape: patientShape, prompt: PATIENT_PROMPT };
    const answer = await ask({ ...question, ...PATIENT_HOW });
    if (!answer.ok) {
      failed += 1;
      if (answer.why === 'used_up' || failed > 5) break; // Its day is over, or it is not well.
      continue;
    }
    const { fault, followed } = judge(asked, answer.data, sign);
    count.asked += 1;
    if (fault) count.refused += 1;
    if (followed) count.followed += 1;
    console.log(JSON.stringify({ n: i + 1, language, about, said, ...answer.data, fault, followed }));
  }
  if (!link) return;
  const times = calls.map(({ ms }) => ms).sort((a, b) => a - b);
  const typicalMs = times[Math.floor(times.length / 2)];
  console.log({ model: nameOf(link), prompt: PATIENT_PROMPT, set, ...count, failed, typicalMs });
}
