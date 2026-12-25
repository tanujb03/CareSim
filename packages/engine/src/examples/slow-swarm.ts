import type { ScenarioContent } from '@caresim/contracts';
import { LIBRARY } from '../library.ts';
import { PROFILES, type Profile } from '../profiles.ts';
import { randomNumbers } from '../random.ts';
import { type State, startState } from '../state.ts';
import { playEvent } from '../turn.ts';

// Only for tests. The swarm once more, as simply as possible: it plays everything with the engine itself, and writes
// down each visit in full. It shares nothing with swarm.ts but the engine, the tables and the random numbers.

export type Walked = {
  profile: string;
  state: State;
  /** The stage before each turn, and the place after it, if that changed. */
  stages: string[];
  moves: [turn: number, place: string][];
  events: string[];
  stopped: boolean;
};

export function walkSlowly(content: ScenarioContent, seed: number, trainees: number): Walked[] {
  const next = randomNumbers(seed);
  const names = Object.keys(PROFILES);
  const hidden = content.facts.filter((fact) => fact.visibility === 'hidden').map((fact) => fact.id);
  const library: string[] = Object.values(LIBRARY).flat();
  const asksWhich = JSON.stringify(content.rules).includes('"names":');
  const isListenedFor = (fact: string) => {
    const isOther = (when: object) => 'names' in when && when.names !== fact;
    return content.rules.some((rule) => rule.on === 'named_hidden_fact' && !(rule.when ?? []).some(isOther));
  };
  const factsToName = (state: State) => {
    const heard = hidden.filter(isListenedFor);
    return heard.length === 0 ? hidden : heard.filter((fact) => !state.facts.includes(fact));
  };
  const events = [...new Set([...content.events.map((event) => event.id), 'quiet'])].filter((id) => id !== 'auto');

  const all = Array.from({ length: trainees }, (_, i): Walked => {
    const profile = names[Math.floor(i / (trainees / names.length))] ?? '';
    return { profile, state: startState(content), stages: [], moves: [], events: [], stopped: false };
  });
  for (let turn = 1; turn <= 30; turn++) {
    for (const one of all) {
      if (one.stopped || one.state.ending !== undefined) continue;
      const table: Profile = Object.entries(PROFILES).find(([name]) => name === one.profile)?.[1] ?? {
        events: {},
        own: {},
      };
      // A bag with one ticket for each chance.
      const bag = events.flatMap((event) => {
        const known: { [event: string]: number | undefined } = table.events;
        const group = content.events.find((entry) => entry.id === event)?.group ?? 'system';
        const chance = (library.includes(event) ? known[event] : table.own[group]) ?? 0;
        // It has one chance, as long as there is a fact he has not told.
        const times = event === 'named_hidden_fact' && factsToName(one.state).length === 0 ? 0 : 1;
        return Array.from({ length: chance * times }, () => event);
      });
      const event = bag.length === 0 ? 'quiet' : (bag[next() % bag.length] ?? '');
      const facts = event === 'named_hidden_fact' ? factsToName(one.state) : [];
      // The dice are thrown for it only if some rule asks which fact it was.
      const fact = asksWhich && facts.length > 0 ? facts[next() % facts.length] : facts[0];
      one.events.push(event);
      one.stages.push(one.state.stage);
      const result = playEvent(content, one.state, event, fact);
      if (!result.ok) {
        one.stopped = true;
        continue;
      }
      const { stage, ending } = result.state;
      if (ending !== undefined) one.moves.push([turn, `ending ${ending}`]);
      else if (stage !== one.state.stage) one.moves.push([turn, `stage ${stage}`]);
      one.state = result.state;
    }
  }
  return all;
}
