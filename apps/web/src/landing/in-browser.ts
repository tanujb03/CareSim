import { playTurn, type State, startState, type TurnEvent } from '@caresim/engine';
import { listen } from './listen.ts';
import { ASKED, type Flower, hasTold, type Moment, REPLIES, type ReplyName } from './replies.ts';
import { SCENE } from './scene.gen.ts';

// The same scene without the API and without an AI (SDD 12.6): the real engine, and his prepared lines. Nothing of it
// leaves this page.

/** One thing that was said or done. `reply`: it was one of the suggested ones, so it is known what it is. */
export type Given = { readonly text?: string; readonly reply?: ReplyName };
export type Played = Moment & {
  readonly flower: Flower;
  readonly line?: string;
  /** They asked him something that has more than one answer. */
  readonly asked: boolean;
  readonly ending?: { readonly id: string; readonly kind: string; readonly line: string };
};

const ENGINE = { ...SCENE, text: {} };
const LISTENING = { stage: 'listening', facts: ['fear_of_falling'], distress: 3 };

/** Trust from 0 to 10 in five broad steps, as the API shows it. */
const moodOf = ({ vars }: State): number => Math.min(5, Math.floor((vars.trust ?? 0) / 2) + 1);

/**
 * What was heard. A suggested reply is known. In words of one's own only fixed phrases are, and what fits none of them
 * counts neither for nor against anybody.
 */
function heard({ text = '', reply }: Given): TurnEvent[] {
  if (reply === undefined) {
    const events = listen(text);
    // They did say something, so he does not sit through a silence.
    return events.length > 0
      ? events
      : [{ event: 'greeted', from: 'words', quote: text, at: 0, certainty: 'uncertain' }];
  }
  const { event } = REPLIES[reply];
  return 'isBody' in REPLIES[reply]
    ? [{ event, from: 'body', source: 'button' }]
    : [{ event, from: 'words', quote: text, at: 0, certainty: 'clear' }];
}

/** `from`: how he was when the API went away in the middle. Without it the scene begins. */
export function createScene(language: string, from?: Moment) {
  const words = SCENE.text[language] ?? SCENE.text.en;
  let state = startState(ENGINE);
  let spoken = 0;
  if (from) {
    // The lowest trust that looks like this: it is never made better than it was.
    state = { ...state, vars: { ...state.vars, trust: 2 * (from.mood - 1) } };
    const stage = SCENE.stages.find(({ cue }) => cue === from.cue)?.id;
    if (stage && hasTold(from.cue))
      state = { ...state, stage, facts: LISTENING.facts, vars: { ...state.vars, distress: LISTENING.distress } };
  }

  /** The line of the moment he is in now, another one each turn. What comes out on this turn is always said. */
  function lineOf(before: State): string {
    const out = state.facts.filter((fact) => !before.facts.includes(fact));
    const said = out.flatMap((fact) => words?.said[fact] ?? []);
    if (said.length > 0) return said.join(' ');
    const lines = words?.stages[state.stage]?.fallback ?? [];
    return lines[spoken % lines.length] ?? '';
  }

  return {
    play(given: Given): Played {
      const before = state;
      const events = heard(given);
      const result = playTurn(ENGINE, before, events);
      if (result.ok) state = result.state;
      const change = (state.vars.trust ?? 0) - (before.vars.trust ?? 0);
      const { cue = '' } = SCENE.stages.find(({ id }) => id === state.stage) ?? {};
      const line = given.text === undefined ? undefined : lineOf(before);
      if (given.text !== undefined) spoken += 1;
      const ending = SCENE.endings.find(({ id }) => id === state.ending);
      return {
        ...{ cue, mood: moodOf(state), description: words?.stages[state.stage]?.cue ?? '' },
        asked: events.some(({ event }) => event === ASKED),
        flower: change > 0 ? 'bloom' : change < 0 ? 'droop' : 'half',
        ...(line === undefined ? {} : { line }),
        ...(ending ? { ending: { ...ending, line: words?.endings[ending.id] ?? '' } } : {}),
      };
    },
  };
}
export type Scene = ReturnType<typeof createScene>;
