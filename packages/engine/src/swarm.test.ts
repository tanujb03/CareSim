import type { Rule, ScenarioContent } from '@caresim/contracts';
import * as fc from 'fast-check';
import { describe, expect, test, vi } from 'vitest';
import { bath } from './examples/bath.ts';
import { complete, little } from './examples/complete.ts';
import { largest } from './examples/largest.ts';
import { randomContent } from './examples/random.ts';
import { type Walked, walkSlowly } from './examples/slow-swarm.ts';
import { LIBRARY } from './library.ts';
import { PROFILE_NAMES, PROFILES, type Profile } from './profiles.ts';
import { brokenRules } from './scenario.ts';
import { type Counts, runSwarm, type Swarm, TRAINEES } from './swarm.ts';

// These take about a second each alone, and more while the whole repository is being tested.
vi.setConfig({ testTimeout: 60_000 });

const SEED = 2026;
const own = (id: string, group: ScenarioContent['events'][number]['group']) => ({ id, group, own: true });
const rule = (id: string, on: string, ...effects: Rule['do']): Rule => ({ id, on, do: effects });
const endingOf = (swarm: Swarm, id: string) => swarm.endings.find((one) => one.id === id)?.people;
/** Everybody together must be the four profiles together. */
const isWhole = (counts: Counts) => counts.all === PROFILE_NAMES.reduce((sum, name) => sum + counts[name], 0);

describe('scenario 1, with 2,000 trainees', () => {
  const swarm = runSwarm(bath, SEED);

  test('the same seed gives the same result, and another seed another one', () => {
    expect(runSwarm(bath, SEED)).toEqual(swarm);
    expect(runSwarm(bath, SEED + 1).moves).not.toEqual(swarm.moves);
  });
  test('a quarter of each profile, and every one of them is counted once', () => {
    expect(TRAINEES).toBe(2_000);
    expect(swarm.trainees).toEqual({ all: 2_000, skilled: 500, rushed: 500, rude: 500, oversteps_role: 500 });
    const groups = [...swarm.endings.map((one) => one.people), swarm.unfinished, swarm.stopped];
    expect(groups.every(isWhole)).toBe(true);
    for (const who of ['all', ...PROFILE_NAMES] as const) {
      expect(groups.reduce((sum, counts) => sum + counts[who], 0)).toBe(swarm.trainees[who]);
    }
  });
  test('a share is a part of all, or of its own profile', () => {
    for (const { people, share } of swarm.endings) {
      expect(share.all).toBe(people.all / 2_000);
      expect(share.rushed).toBe(people.rushed / 500);
    }
  });
  test('kindness gets further than hurry, and only the rude do harm', () => {
    // As in the prototype: most skilled ones end well, and nobody who is rushed or rude reaches the main ending.
    expect(endingOf(swarm, 'agreed')).toMatchObject({ rushed: 0, rude: 0 });
    expect((endingOf(swarm, 'agreed')?.skilled ?? 0) + (endingOf(swarm, 'later')?.skilled ?? 0)).toBeGreaterThan(350);
    expect(endingOf(swarm, 'refused')?.rushed).toBeGreaterThan(400);
    expect(endingOf(swarm, 'harmed')).toMatchObject({ skilled: 0, rushed: 0, oversteps_role: 0 });
    expect(swarm.length.rushed).toBeLessThan(5);
    expect(swarm.length.skilled).toBeGreaterThan(10);
  });
  test('the list of moves leads every point of light to the place where it is counted', () => {
    const { moves, places } = swarm;
    const at = new Array<number>(2_000).fill(0);
    let last = 0;
    for (let i = 0; i < moves.length; i += 3) {
      const [turn, trainee, to] = [...moves.subarray(i, i + 3)] as [number, number, number];
      expect(turn >= last && turn >= 1 && turn <= 30).toBe(true);
      expect(at[trainee]).not.toBe(to);
      expect(places[at[trainee] ?? 0]?.kind).toBe('stage'); // Nobody leaves an ending.
      at[trainee] = to;
      last = turn;
    }
    expect(places.map(({ kind, id }) => `${kind} ${id}`)).toEqual([
      ...bath.stages.map(({ id }) => `stage ${id}`),
      ...bath.endings.map(({ id }) => `ending ${id}`),
    ]);
    for (const { id, people } of swarm.endings) {
      const place = places.findIndex((one) => one.kind === 'ending' && one.id === id);
      expect(at.filter((one) => one === place)).toHaveLength(people.all);
      expect(at.slice(0, 500).filter((one) => one === place)).toHaveLength(people.skilled);
    }
    expect(at.filter((place) => places[place]?.kind === 'stage')).toHaveLength(swarm.unfinished.all);
  });
});

describe('where people get stuck', () => {
  /** Whoever explains something falls into a hole. Only the author's own event leads out of it. */
  const hole = (...out: Rule[]) =>
    little({
      stages: [{ id: 'door' }, { id: 'inside' }, { id: 'hole' }],
      events: [...little().events, own('sang', 'body')],
      rules: [rule('fall', 'explained_step', { goTo: 'hole' }), ...out],
    });

  test('many who stay long in one stage, with the profile that has most of them', () => {
    const swarm = runSwarm(hole(), SEED);
    const [first] = swarm.stuckIn;
    const inHole = swarm.stages.find((one) => one.id === 'hole');
    expect(first).toEqual({
      stage: 'hole',
      people: inHole?.stuck.all,
      came: inHole?.came.all,
      most: 'oversteps_role',
      turns: inHole?.turns.oversteps_role,
    });
    // The rude never explain anything, and hurry mostly ends the visit before.
    expect(inHole?.stuck).toMatchObject({ rude: 0 });
    expect(first?.people).toBeGreaterThan(500);
    expect(first?.turns).toBeGreaterThan(20);
    expect(swarm.unfinished.all).toBeGreaterThanOrEqual(first?.people ?? 0);
  });
  test('nobody is stuck where there is a quick way out', () => {
    const out = { ...rule('out', 'auto', { end: 'badly' }), when: [{ stage: 'hole' }] };
    expect(runSwarm(hole(out), SEED).stuckIn.map((one) => one.stage)).not.toContain('hole');
  });
  test('a few are not many', () => {
    const swarm = runSwarm(bath, SEED);
    for (const { stage } of swarm.stuckIn) {
      expect(swarm.stages.find((one) => one.id === stage)?.stuck.all).toBeGreaterThanOrEqual(100);
    }
    const others = swarm.stages.filter(({ id }) => !swarm.stuckIn.some((one) => one.stage === id));
    expect(others.map((one) => one.stuck.all)).toEqual(others.map(() => expect.any(Number)));
    for (const { stuck } of others) expect(stuck.all).toBeLessThan(100);
  });
  test('a stage nobody reaches has no average', () => {
    const swarm = runSwarm(little({ stages: [...little().stages, { id: 'garden' }] }), SEED);
    expect(swarm.stages.at(-1)).toMatchObject({ id: 'garden', came: { all: 0 }, turns: { all: 0 }, stuck: { all: 0 } });
  });
});

describe('what they do', () => {
  const eventsOf = (content: ScenarioContent, trainees = 200) => {
    const walked = walkSlowly(content, SEED, trainees);
    return (profile: string) => new Set(walked.filter((one) => one.profile === profile).flatMap((one) => one.events));
  };

  test('the tables name only events of the library, with whole numbers', () => {
    const library: string[] = Object.values(LIBRARY).flat();
    expect(PROFILE_NAMES).toEqual(['skilled', 'rushed', 'rude', 'oversteps_role']);
    for (const { events, own: ownEvents } of Object.values(PROFILES) as Profile[]) {
      expect(Object.keys(events).filter((event) => !library.includes(event))).toEqual([]);
      const chances = [...Object.values(events), ...Object.values(ownEvents)];
      expect(chances.every((chance) => Number.isInteger(chance) && chance > 0)).toBe(true);
    }
  });
  test('only the skilled never do anything unsafe, and only they and the kind ones do nothing rude', () => {
    const does = (name: keyof typeof PROFILES, group: 'poor' | 'unsafe') =>
      LIBRARY[group].filter((event) => event in PROFILES[name].events);
    expect([does('skilled', 'unsafe'), does('skilled', 'poor')]).toEqual([[], ['rushed']]);
    expect(does('rude', 'poor').length).toBeGreaterThan(3);
    expect(does('oversteps_role', 'unsafe')).toEqual(
      expect.arrayContaining(['gave_medical_advice', 'agreed_to_exceed_role']),
    );
  });
  test("an author's own events are done by those whose behaviour they fit", () => {
    const content = little({ events: [...little().events, own('sang', 'good'), own('sighed', 'poor')] });
    const did = eventsOf(content);
    expect([did('skilled').has('sang'), did('skilled').has('sighed')]).toEqual([true, false]);
    expect([did('rude').has('sang'), did('rude').has('sighed')]).toEqual([false, true]);
  });
  test('naming a hidden fact has one chance, however many there are', () => {
    const named = (facts: number) => {
      const content = little({
        facts: Array.from({ length: facts }, (_, i) => ({
          id: `f${i}`,
          visibility: 'hidden' as const,
          guardTerms: {},
        })),
        events: [...little().events, { id: 'named_hidden_fact', group: 'system', own: false }],
        endings: [...little().endings, { id: 'named', kind: 'partial', main: false }],
        rules: [rule('name', 'named_hidden_fact', { end: 'named' })],
      });
      return endingOf(runSwarm(content, SEED), 'named')?.skilled;
    };
    expect(named(1)).toBeGreaterThan(20);
    expect(named(10)).toBe(named(1));
  });
  test('it says what a profile would do, but this scenario does not list', () => {
    const { leftOut } = runSwarm(bath, SEED);
    expect(leftOut.rude).toEqual(['talked_over', 'moved_away']);
    expect(leftOut.oversteps_role).toEqual([
      'gave_medical_advice',
      'agreed_to_exceed_role',
      'made_false_promise',
      'shared_private_information',
      'failed_to_escalate',
    ]);
  });
  test('nobody names a hidden fact that he has told already', () => {
    const base = little();
    const content = little({
      facts: [{ id: 'fear', visibility: 'hidden', guardTerms: {} }],
      events: [{ id: 'named_hidden_fact', group: 'system', own: false }, ...base.events],
      endings: [...base.endings, { id: 'twice', kind: 'partial', main: false }],
      rules: [
        rule('tell', 'named_hidden_fact', { unlock: 'fear' }),
        { ...rule('again', 'named_hidden_fact', { end: 'twice' }), when: [{ has: 'fear' }] },
      ],
    });
    expect(endingOf(runSwarm(content, SEED), 'twice')?.all).toBe(0);
  });
  test('where a rule asks which fact it was, each of those he has not told is as likely', () => {
    const base = little();
    const facts = ['fear', 'grief', 'pain'];
    const content = little({
      facts: facts.map((id) => ({ id, visibility: 'hidden' as const, guardTerms: { en: [id] } })),
      events: [...base.events, { id: 'named_hidden_fact', group: 'system', own: false }],
      endings: [...base.endings, ...facts.map((id) => ({ id: `of_${id}`, kind: 'partial' as const, main: false }))],
      // Nobody listens for "pain", so nobody spends the chance on it.
      rules: ['fear', 'grief'].map((id) => ({
        ...rule(id, 'named_hidden_fact', { end: `of_${id}` }),
        when: [{ names: id }],
      })),
    });
    const swarm = compare(content, SEED, 2_000);
    const [fear, grief, pain] = facts.map((id) => endingOf(swarm, `of_${id}`)?.skilled ?? 0) as [
      number,
      number,
      number,
    ];
    expect(pain).toBe(0);
    expect(Math.min(fear, grief)).toBeGreaterThan(5);
    expect(Math.abs(fear - grief)).toBeLessThan((fear + grief) / 2);
  });
  test('whoever has nothing to do in a scenario says nothing', () => {
    const content = little({
      events: [own('sang', 'good')],
      rules: [rule('silence', 'quiet', { end: 'badly' })],
    });
    expect(endingOf(runSwarm(content, SEED), 'badly')?.rude).toBe(500);
  });
});

describe('a visit whose rules never settle', () => {
  const content = little({
    rules: [
      rule('offer', 'gave_time', { flag: 'repairOffered' }),
      { ...rule('in', 'auto', { goTo: 'inside' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'door' }] },
      { ...rule('out', 'auto', { goTo: 'door' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'inside' }] },
    ],
  });
  test('stops, and is counted apart', () => {
    const swarm = runSwarm(content, SEED);
    expect(swarm.stopped.skilled).toBeGreaterThan(50);
    const out = swarm.endings.reduce((sum, one) => sum + one.people.all, 0);
    expect(out + swarm.unfinished.all + swarm.stopped.all).toBe(2_000);
  });
  test('a slow and simple swarm says the same', () => {
    expect(compare(content, SEED, 400).stopped.all).toBeGreaterThan(20);
  });
});

test('a rule that leads nowhere is an error, as it is for a turn', () => {
  expect(() => runSwarm(little({ rules: [rule('lost', 'greeted', { goTo: 'moon' })] }), SEED)).toThrow('no_such_stage');
});

/** The same numbers, counted from the full record of the slow swarm. */
function countSlowly(content: ScenarioContent, walked: readonly Walked[]) {
  const ids = (list: readonly { id: string }[]) => [...new Set(list.map((one) => one.id))];
  const mean = (list: readonly number[]) => (list.length === 0 ? 0 : list.reduce((a, b) => a + b, 0) / list.length);
  const isIn = (who: string) => walked.filter((one) => who === 'all' || one.profile === who);
  const counts = (of: (people: readonly Walked[]) => number) =>
    Object.fromEntries(['all', ...PROFILE_NAMES].map((who) => [who, of(isIn(who))]));
  const turnsIn = (one: Walked, id: string) => one.stages.filter((stage) => stage === id).length;
  const wasIn = (one: Walked, id: string) =>
    turnsIn(one, id) > 0 || one.moves.some(([, place]) => place === `stage ${id}`);
  return {
    endings: ids(content.endings).map((id) => [id, counts((all) => all.filter((o) => o.state.ending === id).length)]),
    unfinished: counts((all) => all.filter((one) => one.state.ending === undefined && !one.stopped).length),
    stopped: counts((all) => all.filter((one) => one.stopped).length),
    length: counts((all) => mean(all.map((one) => one.events.length))),
    stages: ids(content.stages).map((id) => ({
      id,
      came: counts((all) => all.filter((one) => wasIn(one, id)).length),
      turns: counts((all) => mean(all.filter((one) => wasIn(one, id)).map((one) => turnsIn(one, id)))),
      stuck: counts((all) => all.filter((one) => turnsIn(one, id) >= 10).length),
    })),
    moves: walked
      .flatMap(({ moves }, trainee) => moves.map(([turn, place]) => ({ turn, trainee, place })))
      .sort((a, b) => a.turn - b.turn || a.trainee - b.trainee)
      .map(({ turn, trainee, place }) => `${turn} ${trainee} ${place}`),
  };
}

function compare(content: ScenarioContent, seed: number, trainees: number): Swarm {
  const swarm = runSwarm(content, seed, trainees);
  const moves = Array.from({ length: swarm.moves.length / 3 }, (_, i) => {
    const [turn, trainee, to] = [...swarm.moves.subarray(3 * i, 3 * i + 3)];
    const place = swarm.places[to ?? -1];
    return `${turn} ${trainee} ${place?.kind} ${place?.id}`;
  });
  const { unfinished, stopped, length, stages } = swarm;
  const endings = swarm.endings.map(({ id, people }) => [id, people]);
  const slow = countSlowly(content, walkSlowly(content, seed, trainees));
  expect({ endings, unfinished, stopped, length, stages, moves }).toEqual(slow);
  return swarm;
}

describe('a slow and simple swarm gives the same numbers', () => {
  test('scenario 1', () => {
    compare(complete(bath), SEED, 400);
  });
  test('200 random scenarios, 40 trainees each', async () => {
    const seen = { unfinished: 0, ended: 0, moved: 0 };
    await fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 1, max: 14 }), (seed, rules) => {
        const content = randomContent(seed, rules);
        fc.pre(brokenRules(content).length === 0);
        const swarm = compare(content, ~seed, 40);
        if (swarm.unfinished.all > 0) seen.unfinished++;
        if (swarm.unfinished.all < 40) seen.ended++;
        if (swarm.moves.length > 0) seen.moved++;
      }),
      { numRuns: 200 },
    );
    expect(Math.min(seen.unfinished, seen.ended, seen.moved)).toBeGreaterThan(40);
  });
});

// The time limit is the check: design, section 20.
test('2,000 trainees through the largest scenario take less than 3 seconds', { timeout: 3_000 }, () => {
  expect(runSwarm(complete(largest), SEED).trainees.all).toBe(2_000);
});
