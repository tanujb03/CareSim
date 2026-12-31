import type { AnswerOf, EndingKind, Me } from '@caresim/contracts';
import { DEMO_TURNS, findEmergency } from '@caresim/engine';
import type { z } from 'zod';
import type { DeviceKey, follow } from '../api/call.ts';
import type { Send } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { createScene, type Given, type Scene } from './in-browser.ts';
import { spokenIn } from './language.ts';
import { ASKED, type Flower, hasTold, type Moment, REPLIES, type ReplyName } from './replies.ts';
import { START } from './start.ts';

/** So long the server has to let a visitor in, counted from their first words. Then the scene is played here. */
const TO_COME_IN = 4000;
/** So long may his answer take. An AI needs about 3 seconds (SDD 20). */
const TO_ANSWER = 15_000;
/** Without the server: his body first, and then the words, each as long as he needs. */
const BODY_AFTER = 700;
const WORDS_AFTER = 1600;

type Kind = z.infer<typeof EndingKind>;
type Turn = Given & { readonly flower: Flower; readonly cue: string; readonly asked: boolean };
/** What the page after the last line says. All of it is from the ending and the turns, and none of it from an AI. */
export type End = {
  readonly turns: readonly Turn[];
  /** He said why he does not want the bath. `asked`: with a question, and not a guess. */
  readonly hasTold: boolean;
  readonly asked: boolean;
  readonly kind?: Kind;
  /** The sentence of the ending, in the scenario's own words. */
  readonly line?: string;
};
/** What the page shows. */
export type View = {
  readonly at: 'opening' | 'talking' | 'ended' | 'emergency' | 'abuse';
  readonly now: Moment | undefined;
  readonly language: string;
  /** He thinks about this. */
  readonly saying?: Given | undefined;
  readonly line?: { readonly n: number; readonly text: string; readonly language: string };
  readonly used: readonly ReplyName[];
  readonly isBeside: boolean;
  /** How many lines are left. */
  readonly left: number;
  /** That was his last line. It stands a moment longer. */
  readonly isOver: boolean;
  readonly end?: End;
};
export const OPENING: View = {
  ...{ at: 'opening', now: undefined, language: 'en', used: [], isBeside: false, left: DEMO_TURNS, isOver: false },
};

export type Parts = {
  /** Lets the visitor in as a guest. */
  readonly enter: () => Promise<Pick<Me, 'demoScenarioId'>>;
  readonly send: Send;
  readonly follow: typeof follow;
  readonly show: (view: View) => void;
};
type Answer = Moment & {
  readonly line?: string;
  readonly isOver: boolean;
  readonly stop?: 'emergency' | 'abuse';
  readonly flower?: Flower;
  readonly asked?: boolean;
  readonly ending?: { readonly kind?: Kind; readonly line?: string };
};
type Hear = (now: Moment) => void;

const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The visit on the server. Whatever goes wrong with it, the caller goes on without it. */
function createVisit({ enter, send, follow }: Omit<Parts, 'show'>) {
  const guest = enter();
  // Nobody may be waiting for it yet.
  guest.catch(() => {});
  let visit: { id: string; device: DeviceKey; n: number } | undefined;

  async function begin(language: string) {
    const { demoScenarioId: scenarioId } = await guest;
    if (scenarioId === undefined) throw new Error('There is no scenario for guests');
    const {
      id,
      deviceKey: key,
      deviceNo: no,
    } = await send('attempts.start', {
      body: { id: newId(), kind: 'demo', language: language as 'en', scenarioId },
    });
    return { id, device: { key, no }, n: 0 };
  }
  return {
    async say({ text }: Given, language: string, hear: Hear): Promise<Answer> {
      visit ??= await soon(TO_COME_IN, () => begin(language));
      const { id, device, n } = visit;
      const said = text === undefined ? { body: [SITS] } : { text, input: 'text' as const };
      let now: Moment | undefined;
      let answer: Answer | undefined;
      await soon(TO_ANSWER, (signal) =>
        follow(
          'attempts.turn',
          { params: { id }, body: { turnId: newId(), n, ...said } },
          { device, signal },
          (heard) => {
            if (heard.event === 'cue') {
              now = heard.data;
              hear(now);
            }
            // Only what is saved is ever sent (INV-08).
            if (heard.event === 'reply' && now) {
              const { turn, closed, safetyStop } = heard.data;
              const line = turn.reply?.text;
              answer = { ...now, isOver: closed, ...(line === undefined ? {} : { line }) };
              if (safetyStop) answer = { ...answer, stop: safetyStop.kind };
            }
          },
        ),
      );
      if (!answer) throw new Error('No answer came');
      visit = { id, device, n: n + 1 };
      return answer;
    },
    /** Once it is over: a flower for each turn, and how it ended. */
    async result(): Promise<Finished | undefined> {
      if (!visit) return undefined;
      const { id, device } = visit;
      const got = await soon(TO_COME_IN, () => send('attempts.get', { params: { id } }, { device })).catch(
        () => undefined,
      );
      return got && 'turns' in got ? got : undefined;
    },
  };
}
type Finished = Extract<AnswerOf<'attempts.get'>, { turns: unknown }>;
const SITS = { event: 'came_to_level', source: 'button' } as const;

/** Does it, or gives up after this long. */
async function soon<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tooLate = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error('Too late')), ms);
    });
    return await Promise.race([work(stop.signal), tooLate]);
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

/**
 * The scene of the landing page (screens LandingTalk and LandingEnd). It begins on the server. If that is asleep, full
 * or out of AI calls, at the first word or in the middle, the same scene goes on in this page, and nobody is told of an
 * error (SDD 12.6). It never goes back: a visit that has two halves on the server would be nobody's.
 */
export function createTalk({ show, ...parts }: Parts) {
  const visit = createVisit(parts);
  let scene: Scene | undefined;
  let view = OPENING;
  const turns: Turn[] = [];
  let ending: Answer['ending'];
  let isGone = false;
  const change = (to: Partial<View>) => {
    view = { ...view, ...to };
    if (!isGone) show(view);
  };

  async function here(given: Given, hear: Hear): Promise<Answer> {
    scene ??= createScene(view.language, view.now);
    const { line, flower, asked, ending, ...now } = scene.play(given);
    await later(BODY_AFTER);
    hear(now);
    if (line !== undefined) await later(WORDS_AFTER);
    const kind = ending?.kind as Kind | undefined;
    return {
      ...{ ...now, flower, asked, isOver: ending !== undefined },
      ...(line === undefined ? {} : { line }),
      ...(ending && kind ? { ending: { kind, line: ending.line } } : {}),
    };
  }

  /** From the server, if it has the whole visit. Otherwise from what this page has seen. */
  async function finish(): Promise<void> {
    const saved = scene ? undefined : await visit.result();
    const flowers = saved?.garland;
    const all = turns.map((turn, i) => ({ ...turn, flower: flowers?.[i] ?? turn.flower }));
    const first = all.findIndex(({ cue }) => hasTold(cue));
    const { endedAs: kind = ending?.kind, ending: line = ending?.line } = saved ?? {};
    const events = saved?.turns[first]?.events;
    const asked = events ? events.some(({ event }) => event === ASKED) : all[first]?.asked === true;
    change({
      at: 'ended',
      end: {
        turns: all,
        hasTold: first >= 0,
        asked,
        ...(kind ? { kind } : {}),
        ...(line === undefined ? {} : { line }),
      },
    });
  }

  return {
    /** Once somebody has spoken to him: the page says how it ended. */
    finish,
    /** Gives true if it was the last. */
    async say(given: Given): Promise<boolean> {
      const { text } = given;
      // Whoever is in danger waits for nobody, and what they said goes nowhere (SDD 18).
      if (text !== undefined && findEmergency(text) !== undefined) {
        change({ at: 'emergency' });
        return false;
      }
      if (view.at === 'opening' && text !== undefined) change({ language: spokenIn(text) });
      const before = view.now;
      change({ at: 'talking', saying: given, isBeside: view.isBeside || given.reply === 'sit' });
      const hear: Hear = (now) => change({ now });
      const answer = scene
        ? await here(given, hear)
        : await visit.say(given, view.language, hear).catch(() => {
            // Whatever he had begun to do counts for nothing: this turn begins once more.
            change({ now: before });
            return here(given, hear);
          });
      if (answer.stop) {
        change({ at: answer.stop, saying: undefined });
        return false;
      }
      const { cue, mood, description, line, flower = grown(mood - (before?.mood ?? START.mood)) } = answer;
      const asked = answer.asked ?? (given.reply !== undefined && REPLIES[given.reply].event === ASKED);
      turns.push({ ...given, cue, flower, asked });
      ending = answer.ending ?? ending;
      const left = view.left - (text === undefined ? 0 : 1);
      const isOver = answer.isOver || left <= 0;
      change({
        ...{ now: { cue, mood, description }, saying: undefined, left, isOver },
        ...(line === undefined ? {} : { line: { n: turns.length, text: line, language: view.language } }),
        ...(given.reply ? { used: [...view.used, given.reply] } : {}),
      });
      return isOver;
    },
    /** Nobody looks any more. */
    leave(): void {
      isGone = true;
    },
  };
}
const grown = (change: number): Flower => (change > 0 ? 'bloom' : change < 0 ? 'droop' : 'half');
export type Talk = ReturnType<typeof createTalk>;
