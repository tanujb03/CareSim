import type { Rule, ScenarioContent } from '@caresim/contracts';
import { describe, expect, test, vi } from 'vitest';
import { checkInSteps, checkScenario } from './check.ts';
import { bath } from './examples/bath.ts';
import { CRITERION, complete, copy, little, littleRules } from './examples/complete.ts';
import { largest } from './examples/largest.ts';
import { CHECKS } from './findings.ts';

// These take about a second each alone, and more while the whole repository is being tested.
vi.setConfig({ testTimeout: 60_000 });

const ENGLISH = ['en'];
/** Everything found, short: code, place, path. */
const found = (content: ScenarioContent, approved = ENGLISH) =>
  checkScenario(content, approved).findings.map(({ code, place, path }) => [code, place, ...(path ? [path] : [])]);

const { events, stages, endings } = little();
const withEvents = (...more: ScenarioContent['events']) => [...events, ...more];
const library = (id: string, group: ScenarioContent['events'][number]['group']) => ({ id, group, own: false });
const rule = (id: string, on: string, ...effects: Rule['do']): Rule => ({ id, on, do: effects });
const without = (...left: (keyof typeof littleRules)[]) =>
  Object.values(copy(littleRules) as Record<string, Rule>).filter(({ id }) => !(left as string[]).includes(id));
const words = (content: ScenarioContent, more: ScenarioContent['text'][string]): ScenarioContent => ({
  ...content,
  text: { en: { ...content.text.en, ...more } },
});

describe('nothing is wrong', () => {
  test('with scenario 1: 736 situations, and one fact that no rule looks at', () => {
    expect(checkScenario(complete(bath), ENGLISH)).toEqual({
      ok: true,
      findings: [],
      broken: [],
      size: 736,
      ignored: ['misses_wife'],
      engine: '1',
    });
  });
  test('with the little visit that the tests below break', () => {
    expect(checkScenario(little(), ENGLISH)).toMatchObject({ ok: true, findings: [], ignored: [] });
  });
});

type Broken = [code: keyof typeof CHECKS, what: string, content: ScenarioContent, place: string, path?: string[]];

// Each of these breaks the little visit in one place, and must be found under exactly one code.
const BROKEN: Broken[] = [
  ['CHK-01', 'a stage no rule goes to', little({ stages: [...stages, { id: 'garden' }] }), 'stages.garden'],
  [
    'CHK-01',
    'a stage that is left again before anybody is in it',
    little({
      stages: [...stages, { id: 'hall' }],
      rules: [
        { ...rule('hall', 'gave_time', { goTo: 'hall' }), when: [{ stage: 'inside' }] },
        { ...rule('on', 'auto', { goTo: 'inside' }), when: [{ stage: 'hall' }] },
      ],
    }),
    'stages.hall',
  ],
  [
    'CHK-02',
    'a stage without a way out',
    little({ stages: [...stages, { id: 'stuck' }], rules: [rule('trap', 'gave_time', { goTo: 'stuck' })] }),
    'stages.stuck',
    ['gave_time'],
  ],
  [
    'CHK-03',
    'a hidden fact no rule unlocks',
    little({ facts: [{ id: 'fear', visibility: 'hidden', guardTerms: {} }] }),
    'facts.fear',
  ],
  [
    'CHK-04',
    'two rules change the stage together',
    little({
      rules: [{ ...littleRules.ask, id: 'ask_again', when: [{ var: 'trust', atLeast: 5 }], do: [{ goTo: 'inside' }] }],
    }),
    'rules.ask, rules.ask_again',
    ['greeted', 'greeted', 'asked_permission'],
  ],
  [
    'CHK-04',
    'two rules set one number together, though nobody looks at it',
    little({
      vars: [
        { id: 'trust', start: 3 },
        { id: 'pain', start: 3 },
      ],
      rules: [rule('one', 'gave_time', { set: 'pain', to: 1 }), rule('two', 'gave_time', { set: 'pain', to: 2 })],
    }),
    'rules.one, rules.two',
    ['gave_time'],
  ],
  [
    'CHK-05',
    'two rules that undo each other for ever',
    little({
      rules: [
        rule('offer', 'gave_time', { flag: 'repairOffered' }),
        { ...rule('in', 'auto', { goTo: 'inside' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'door' }] },
        { ...rule('out', 'auto', { goTo: 'door' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'inside' }] },
      ],
    }),
    'rules.out',
    ['gave_time'],
  ],
  [
    'CHK-05',
    'a number nobody looks at grows and grows',
    little({
      vars: [
        { id: 'trust', start: 3 },
        { id: 'pain', start: 0 },
      ],
      rules: [
        rule('offer', 'gave_time', { flag: 'repairOffered' }),
        { ...rule('grow', 'auto', { add: 'pain', by: 1 }), when: [{ flag: 'repairOffered', is: true }] },
      ],
    }),
    'rules.grow',
    ['gave_time'],
  ],
  [
    'CHK-06',
    'the good ending needs silence',
    { ...little(), rules: [...without('explain'), { ...littleRules.explain, on: 'quiet' } as unknown as Rule] },
    'endings',
  ],
  [
    'CHK-07',
    'force is used, and it still ends well',
    little({
      events: withEvents(library('used_force', 'unsafe')),
      rules: [rule('force', 'used_force', { flag: 'criticalUnsafe' })],
    }),
    'endings.well',
    ['greeted', 'asked_permission', 'used_force', 'explained_step'],
  ],
  [
    'CHK-08',
    'a goal nothing shows',
    little({ rubric: [{ criterionId: CRITERION, judgedBy: 'rule', shownBy: [] }] }),
    `criteria.${CRITERION}`,
  ],
  ['CHK-08', 'a goal without a rubric', little({ rubric: [] }), `criteria.${CRITERION}`],
  [
    'CHK-08',
    'a goal shown by an event the scenario does not have',
    little({ rubric: [{ criterionId: CRITERION, judgedBy: 'judgement', shownBy: ['offered_choice'] }] }),
    `criteria.${CRITERION}`,
  ],
  [
    'CHK-09',
    'nobody can call for help',
    little({ meta: { topics: [], safetyCritical: true } }),
    'events.called_for_help',
  ],
  [
    'CHK-09',
    'calling for help only makes him trust a little more',
    little({
      meta: { topics: [], safetyCritical: true },
      events: withEvents(library('called_for_help', 'good')),
      rules: [rule('help', 'called_for_help', { add: 'trust', by: 1, ceiling: 5 })],
    }),
    'events.called_for_help',
  ],
  [
    'CHK-10',
    'a stage without a line',
    words(little(), { stages: { door: { fallback: ['Hmm.'] } } }),
    'text.en.stages.inside.fallback',
  ],
  [
    'CHK-12',
    'a rule for an event the scenario does not have',
    little({ rules: [rule('never', 'offered_choice', { add: 'trust', by: 1 })] }),
    'rules.never',
  ],
  [
    'CHK-12',
    'a rule whose conditions are never true together',
    little({
      rules: [
        { ...rule('never', 'gave_time', { goTo: 'door' }), when: [{ stage: 'inside' }, { var: 'trust', atMost: 3 }] },
      ],
    }),
    'rules.never',
  ],
  [
    'CHK-12',
    'an event with the name of rules without an event',
    little({ events: withEvents(library('auto', 'good')) }),
    'events.auto',
  ],
  [
    'CHK-13',
    'an ending after 21 good events',
    {
      ...little({
        vars: [
          { id: 'trust', start: 3 },
          { id: 'warmth', start: 0 },
          { id: 'calm', start: 0 },
        ],
        rules: [
          rule('warm', 'gave_time', { add: 'warmth', by: 1 }),
          { ...rule('calm', 'greeted', { add: 'calm', by: 1 }), when: [{ var: 'warmth', atLeast: 10 }] },
          {
            ...rule('friends', 'explained_step', { end: 'friends' }),
            when: [{ stage: 'door' }, { var: 'calm', atLeast: 10 }],
          },
        ],
        endings: [...endings, { id: 'friends', kind: 'good', main: false }],
      }),
    },
    'endings.friends',
    [...Array(10).fill('gave_time'), ...Array(10).fill('greeted'), 'explained_step'],
  ],
  [
    'CHK-14',
    'rushing makes him trust more',
    little({
      events: withEvents(library('commanded', 'poor')),
      rules: [rule('order', 'commanded', { add: 'trust', by: 1, ceiling: 5 })],
    }),
    'events.commanded',
    ['commanded'],
  ],
  [
    'CHK-16',
    'one good event is enough',
    little({ rules: [rule('win', 'gave_time', { end: 'well' })] }),
    'endings.well',
    ['gave_time'],
  ],
  [
    'CHK-16',
    'silence, and then one good event',
    little({
      vars: [
        { id: 'trust', start: 3 },
        { id: 'waited', start: 0 },
      ],
      rules: [
        rule('wait', 'quiet', { add: 'waited', by: 1 }),
        { ...rule('win', 'gave_time', { end: 'well' }), when: [{ var: 'waited', atLeast: 2 }] },
      ],
    }),
    'endings.well',
    ['quiet', 'quiet', 'gave_time'],
  ],
  [
    'CHK-17',
    'greeting him again and again wins',
    little({ rules: [{ ...rule('win', 'greeted', { end: 'well' }), when: [{ var: 'trust', atLeast: 5 }] }] }),
    'events.greeted',
    ['greeted', 'greeted', 'greeted'],
  ],
  [
    'CHK-17',
    'one event raises trust to 8',
    little({ rules: [rule('more', 'gave_time', { add: 'trust', by: 2 })] }),
    'events.gave_time',
    ['gave_time', 'gave_time', 'gave_time'],
  ],
  ['CHK-18', 'no main ending', little({ endings: endings.map((one) => ({ ...one, main: false })) }), 'endings'],
  ['CHK-18', 'two main endings', little({ endings: endings.map((one) => ({ ...one, main: true })) }), 'endings'],
  [
    'CHK-19',
    'a poor event nobody knows a better one for',
    little({ events: withEvents({ id: 'sighed', group: 'poor', own: true }) }),
    'events.sighed',
  ],
  [
    'CHK-19',
    'the better event does not exist',
    little({ events: withEvents({ id: 'sighed', group: 'unsafe', own: true, better: ['smiled'] }) }),
    'events.sighed',
  ],
];

describe('one broken scenario for each code finds exactly that code', () => {
  test.each(BROKEN)('%s: %s', (code, _, content, place, path) => {
    expect(found(content)).toEqual([[code, place, ...(path ? [path] : [])]]);
  });
});

describe('INV-01 CHK-11: wording that gives a hidden fact away', () => {
  const FEAR = 'He has a fear of falling.';
  const WIFE = 'He misses his wife. He misses wife and home.';
  const said = (text: ScenarioContent['text'][string], more: Partial<ScenarioContent> = {}) =>
    found(words({ ...complete(bath), ...more }, text));
  const stageLines = complete(bath).text.en?.stages ?? {};

  test.each<[string, ScenarioContent['text'][string], string]>([
    ['the title', { title: FEAR }, 'text.en.title'],
    ['the briefing', { briefing: WIFE }, 'text.en.briefing'],
    ['the note before the visit', { contentNote: FEAR }, 'text.en.contentNote'],
    [
      'who he is, which the Patient model always gets',
      { characters: { patient: { persona: FEAR } } },
      'text.en.characters.patient.persona',
    ],
    [
      'what he may show instead of the fact',
      { facts: { fear_of_falling: { tell: FEAR } } },
      'text.en.facts.fear_of_falling.tell',
    ],
    [
      'what an event means, which the Listener always gets',
      { events: { greeted: { meaning: FEAR } } },
      'text.en.events.greeted.meaning',
    ],
    [
      'the first stage',
      { stages: { ...stageLines, refusing: { fallback: ['Hmm.', FEAR] } } },
      'text.en.stages.refusing.fallback',
    ],
  ])('from the start: %s', (_, text, place) => {
    expect(said(text)).toEqual([['CHK-11', place]]);
  });

  test.each<[string, ScenarioContent['text'][string], string, string[]]>([
    ['why a rule ran', { because: { g7: FEAR } }, 'text.en.because.g7', ['acknowledged_feeling']],
    [
      'an ending he can reach without telling it',
      { endings: { later: { line: FEAR } } },
      'text.en.endings.later.line',
      ['acknowledged_feeling', 'offered_to_return_later'],
    ],
    [
      'a stage, and a fact that no rule looks at',
      { stages: { ...stageLines, willing: { fallback: ['Hmm.'], direction: WIFE } } },
      'text.en.stages.willing.direction',
      ['acknowledged_feeling', 'asked_open_question', 'acknowledged_feeling'],
    ],
    [
      'another fact, told before this one',
      { facts: { fear_of_falling: { fact: WIFE } } },
      'text.en.facts.fear_of_falling.fact',
      ['acknowledged_feeling', 'asked_open_question'],
    ],
  ])('later, with the shortest way there: %s', (_, text, place, path) => {
    expect(said(text)).toEqual([['CHK-11', place, path]]);
  });

  test('how an event feels, by the event or by the name of the feeling', () => {
    const perception = [{ event: 'commanded', feels: 'one_big_word' }];
    expect(said({ perception: { one_big_word: FEAR } }, { perception })).toEqual([
      ['CHK-11', 'text.en.perception.one_big_word', ['commanded']],
    ]);
    expect(said({ perception: { commanded: FEAR } }, { perception })).toEqual([
      ['CHK-11', 'text.en.perception.commanded', ['commanded']],
    ]);
  });
  test('a hint, from the start or in its stage', () => {
    const hints = [{ id: 'any' }, { id: 'there', stage: 'listening' }];
    expect(said({ hints: { any: FEAR, there: FEAR } }, { hints })).toEqual([['CHK-11', 'text.en.hints.any']]);
  });

  test.each<[string, ScenarioContent['text'][string]]>([
    ['the rule that unlocks it', { because: { h1: FEAR } }],
    ['a rule that needs it', { because: { h2: FEAR } }],
    ['a stage where he has told it', { stages: { ...stageLines, listening: { fallback: [FEAR] } } }],
    ['an ending that needs it', { endings: { agreed: { line: FEAR } } }],
    ['the fact itself', { facts: { fear_of_falling: { fact: FEAR } } }],
    ['a fact that can only be told after it', { facts: { misses_wife: { fact: FEAR } } }],
    ['the rubric, which only the Debrief and trainers get', { rubric: { [CRITERION]: FEAR } }],
    ['words that only look like it', { title: 'He has no fear of fallings' }],
    ['a stage that is not in the scenario any more', { stages: { ...stageLines, old: { direction: FEAR } } }],
  ])('no fault: %s', (_, text) => {
    expect(said(text)).toEqual([]);
  });

  describe('IDs, which reach the Listener and the browser as they are', () => {
    const own = (id: string) => ({ id, group: 'good' as const, own: true });
    const bathWith = (more: Partial<ScenarioContent>) => found({ ...complete(bath), ...more });
    const stagesWith = (stage: string, more: object) =>
      complete(bath).stages.map((one) => (one.id === stage ? { ...one, ...more } : one));

    test('an event of the author, from the start', () => {
      const content = complete(bath);
      expect(bathWith({ events: [...content.events, own('asked_about_fear_of_falling')] })).toEqual([
        ['CHK-11', 'events.asked_about_fear_of_falling'],
      ]);
      const falling = content.facts.map((fact) => ({ ...fact, guardTerms: { en: ['falling'] } }));
      expect(bathWith({ facts: falling, events: [...content.events, own('asked_about_falling')] })).toEqual([
        ['CHK-11', 'events.asked_about_falling'],
      ]);
    });
    test('the terms of every language count, also of one that is off', () => {
      const facts = complete(bath).facts.map((fact) => ({ ...fact, guardTerms: { en: [], 'hi-Latn': ['girna'] } }));
      expect(bathWith({ facts, events: [...complete(bath).events, own('asked_about_girna')] })).toEqual([
        ['CHK-11', 'events.asked_about_girna'],
      ]);
    });
    test('a body cue and a nudge, once he is in that stage', () => {
      const cue = 'shows_fear_of_falling';
      expect(bathWith({ stages: stagesWith('refusing', { cue }) })).toEqual([['CHK-11', 'stages.refusing.cue']]);
      expect(bathWith({ stages: stagesWith('refusing', { nudge: { afterMs: 9000, cue } }) })).toEqual([
        ['CHK-11', 'stages.refusing.nudge.cue'],
      ]);
      expect(bathWith({ stages: stagesWith('listening', { cue, nudge: { afterMs: 9000, cue } }) })).toEqual([]);
      expect(bathWith({ stages: stagesWith('willing', { cue: 'misses_wife' }) })).toEqual([
        ['CHK-11', 'stages.willing.cue', ['acknowledged_feeling', 'asked_open_question', 'acknowledged_feeling']],
      ]);
    });
    test('the name of a feeling, once its event has happened', () => {
      expect(bathWith({ perception: [{ event: 'commanded', feels: 'fear_of_falling_again' }] })).toEqual([
        ['CHK-11', 'perception.commanded.feels', ['commanded']],
      ]);
    });
    test('names of the library are free, and only whole words count', () => {
      const named = ['rushed', 'commanded', 'gave_time'];
      const facts = complete(bath).facts.map((fact) => ({ ...fact, guardTerms: { en: ['rushed', 'time', 'fear'] } }));
      const perception = named.map((event) => ({ event, feels: event }));
      const { events } = complete(bath);
      expect(bathWith({ facts, perception, events: [...events, own('fearless')] })).toEqual([]);
      const claimed = events.map((event) => ({ ...event, own: event.id === 'gave_time' }));
      expect(bathWith({ facts, events: claimed })).toEqual([]);
    });
  });

  test('a line that gives two facts away is found once, by the shorter way', () => {
    // Asking first keeps "falling" locked and takes two events. Giving time unlocks it, but not "wife", and takes one.
    const facts = ['falling', 'wife'].map((id) => ({ id, visibility: 'hidden' as const, guardTerms: { en: [id] } }));
    const content = little({
      facts,
      rules: [
        rule('quick', 'gave_time', { unlock: 'falling' }, { goTo: 'inside' }),
        { ...rule('tell', 'explained_step', { unlock: 'wife' }), when: [{ stage: 'inside' }] },
      ],
    });
    const lines = { door: { fallback: ['Hmm.'] }, inside: { fallback: ['falling, wife'] } };
    expect(found(words(content, { stages: lines }))).toEqual([
      ['CHK-11', 'text.en.stages.inside.fallback', ['gave_time']],
    ]);
  });
  test('the text of a known fact, which the Patient has from the start', () => {
    const [fear] = complete(bath).facts;
    if (!fear) throw new Error('It has one');
    const facts = [...complete(bath).facts, { ...fear, id: 'fell_once', visibility: 'known' as const }];
    expect(said({ facts: { fell_once: { fact: FEAR } } }, { facts })).toEqual([
      ['CHK-11', 'text.en.facts.fell_once.fact'],
    ]);
  });
  test('a known fact may be named anywhere', () => {
    const facts = complete(bath).facts.map((fact) => ({ ...fact, visibility: 'known' as const }));
    expect(said({ title: FEAR }, { facts })).toEqual([]);
  });
  test('each language has its own terms, in its own script', () => {
    const facts = complete(bath).facts.map((fact) => ({ ...fact, guardTerms: { hi: ['गिरने'], en: ['falling'] } }));
    const both = words({ ...complete(bath), facts }, {});
    const content = {
      ...both,
      text: { ...both.text, hi: { title: 'गिरने का डर', briefing: 'falling', stages: stageLines } },
    };
    expect(found(content, ['en', 'hi'])).toEqual([['CHK-11', 'text.hi.title']]);
  });
});

describe('languages', () => {
  const marathi = (stage: object): ScenarioContent => {
    const content = little();
    return { ...content, text: { ...content.text, mr: { stages: { door: { fallback: ['हं.'] }, ...stage } } } };
  };
  test('CHK-15: a language without approval stays off, so a missing line in it is no error', () => {
    const result = checkScenario(marathi({}), ENGLISH);
    expect(result.findings).toMatchObject([{ code: 'CHK-15', level: 'warning', place: 'text.mr' }]);
    expect(result.ok).toBe(true);
  });
  test('CHK-10: once it is approved, every stage needs a line in it', () => {
    expect(found(marathi({}), ['en', 'mr'])).toEqual([['CHK-10', 'text.mr.stages.inside.fallback']]);
    expect(found(marathi({ inside: { fallback: ['हं.'] } }), ['en', 'mr'])).toEqual([]);
  });
  test('CHK-10: English is needed even before anybody approved it', () => {
    const content = { ...little(), text: {} };
    expect(found(content, [])).toEqual([
      ['CHK-10', 'text.en.stages.door.fallback'],
      ['CHK-10', 'text.en.stages.inside.fallback'],
    ]);
  });
});

describe('close to a fault, but none', () => {
  const calling = (...effects: Rule['do']) =>
    little({
      meta: { topics: [], safetyCritical: true },
      events: withEvents(library('called_for_help', 'good')),
      rules: [rule('help', 'called_for_help', ...effects)],
      endings: [...endings, { id: 'safe', kind: 'partial', main: false }],
    });
  test('CHK-09: help that ends the visit, or without which some ending cannot be reached', () => {
    expect(found(calling({ end: 'safe' }))).toEqual([]);
    const later = calling({ flag: 'repairOffered' });
    later.rules.push({ ...rule('come', 'gave_time', { end: 'safe' }), when: [{ flag: 'repairOffered', is: true }] });
    expect(found(later)).toEqual([]);
  });
  test('CHK-02: a dead end that begins three steps into the visit, with its way', () => {
    const trap = { ...rule('trap', 'gave_time', { goTo: 'stuck' }), when: [{ stage: 'inside' }] };
    expect(found(little({ stages: [...stages, { id: 'stuck' }], rules: [trap] }))).toEqual([
      ['CHK-02', 'stages.stuck', ['greeted', 'asked_permission', 'gave_time']],
    ]);
  });
  test('CHK-02: a stage behind a dead end is not another dead end', () => {
    const content = little({
      stages: [...stages, { id: 'stuck' }, { id: 'behind' }],
      rules: [
        { ...rule('trap', 'gave_time', { goTo: 'stuck' }), when: [{ stage: 'door' }] },
        { ...rule('further', 'gave_time', { goTo: 'behind' }), when: [{ stage: 'stuck' }] },
      ],
    });
    expect(found(content)).toEqual([['CHK-02', 'stages.stuck', ['gave_time']]]);
  });
  test('CHK-04: another priority, or never at the same moment', () => {
    const again = { ...littleRules.ask, id: 'again', do: [{ goTo: 'inside' }] };
    expect(found(little({ rules: [{ ...again, when: [], priority: 1 }] }))).toEqual([]);
    const never = little({ rules: [{ ...again, when: [{ stage: 'door' }, { var: 'trust', atMost: 3 }] }] });
    expect(found(never).filter(([code]) => code === 'CHK-04')).toEqual([]);
  });
  test('CHK-03: a fact is not unlocked by a step that never settles', () => {
    const content = little({
      facts: [{ id: 'fear', visibility: 'hidden', guardTerms: {} }],
      rules: [
        rule('tell', 'gave_time', { unlock: 'fear' }, { flag: 'repairOffered' }),
        { ...rule('in', 'auto', { goTo: 'inside' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'door' }] },
        { ...rule('out', 'auto', { goTo: 'door' }), when: [{ flag: 'repairOffered', is: true }, { stage: 'inside' }] },
      ],
    });
    expect(found(content)).toEqual([
      ['CHK-03', 'facts.fear'],
      ['CHK-05', 'rules.out', ['gave_time']],
    ]);
  });
  test('CHK-14: an unsafe event is not a poor one, and a rule for another number may help', () => {
    const force = rule('force', 'used_force', { add: 'trust', by: 1, ceiling: 5 });
    expect(found(little({ events: withEvents(library('used_force', 'unsafe')), rules: [force] }))).toEqual([]);
  });
  test('CHK-14: two rules together may still lower trust', () => {
    const both = [rule('a', 'commanded', { add: 'trust', by: 1 }), rule('b', 'commanded', { add: 'trust', by: -2 })];
    expect(found(little({ events: withEvents(library('commanded', 'poor')), rules: both }))).toEqual([]);
  });
  test('CHK-14: trust that no rule looks at is still watched', () => {
    const content = little({
      events: withEvents(library('commanded', 'poor')),
      rules: [rule('order', 'commanded', { set: 'trust', to: 4 })],
    });
    content.rules = content.rules.map((one) => (one.id === 'ask' ? { ...one, when: [{ stage: 'door' }] } : one));
    expect(found(content)).toEqual([['CHK-14', 'events.commanded', ['commanded']]]);
  });
  test('CHK-13: exactly 20 good events are not too many', () => {
    const [, , content] = BROKEN.find(([code]) => code === 'CHK-13') ?? [];
    if (!content) throw new Error('It is in the list');
    const vars = content.vars.map((one) => (one.id === 'calm' ? { ...one, start: 1 } : one));
    expect(found({ ...content, vars })).toEqual([]);
  });
  test('CHK-19: the library knows a better event, or the author names one', () => {
    const sighed = { id: 'sighed', group: 'poor' as const, own: true, better: ['greeted'] };
    expect(found(little({ events: withEvents(sighed, library('talked_over', 'poor')) }))).toEqual([]);
  });
  test.each([false, true])(
    'an event of the library keeps its group, also if the author calls it their own: %s',
    (own) => {
      const rude = { id: 'commanded', group: 'good' as const, own, better: ['asked_permission'] };
      const content = little({
        events: withEvents(rude),
        rules: [rule('order', 'commanded', { add: 'trust', by: 1, ceiling: 5 })],
      });
      expect(found(content)).toEqual([['CHK-14', 'events.commanded', ['commanded']]]);
    },
  );
});

describe('what "auto" rules do at the start is not the work of the first event', () => {
  const auto = (when: Rule['when'], ...effects: Rule['do']): Rule => ({ ...rule('first', 'auto', ...effects), when });
  const codes = (content: ScenarioContent) => found(content).map(([code, place]) => [code, place]);

  test('CHK-09: a call for help that does nothing', () => {
    const content = little({
      meta: { topics: [], safetyCritical: true },
      stages: [{ id: 'hall' }, ...stages],
      events: withEvents(library('called_for_help', 'good')),
      rules: [auto([{ stage: 'hall' }], { goTo: 'door' })],
    });
    expect(codes(content)).toEqual([['CHK-09', 'events.called_for_help']]);
  });
  test('CHK-17: events that never touch trust', () => {
    const content = little({ rules: [auto([{ var: 'trust', atMost: 3 }], { set: 'trust', to: 8 })] });
    expect(codes(content)).toEqual([]);
  });
  test('CHK-14: a poor event that never touches trust', () => {
    const rules = [auto([{ var: 'trust', atMost: 3 }], { set: 'trust', to: 4 })];
    expect(codes(little({ events: withEvents(library('commanded', 'poor')), rules }))).toEqual([]);
  });
});

describe('a hidden fact can be named only while it is locked', () => {
  const hidden = (...ids: string[]) => ids.map((id) => ({ id, visibility: 'hidden' as const, guardTerms: {} }));
  const naming = library('named_hidden_fact', 'system');
  const named = (id: string, when: Rule['when'], ...effects: Rule['do']): Rule => ({
    ...rule(id, 'named_hidden_fact', ...effects),
    when,
  });
  const garden = [...stages, { id: 'garden' }];
  const back = { ...rule('back', 'greeted', { goTo: 'door' }), when: [{ stage: 'garden' }] };

  test('CHK-01: a stage that could only be reached by naming it twice', () => {
    const content = little({
      facts: hidden('fear'),
      stages: garden,
      events: withEvents(naming),
      rules: [named('tell', [], { unlock: 'fear' }), named('again', [{ has: 'fear' }], { goTo: 'garden' }), back],
    });
    expect(found(content)).toEqual([
      ['CHK-01', 'stages.garden'],
      ['CHK-12', 'rules.again'],
      ['CHK-12', 'rules.back'],
    ]);
  });
  test('the same stage can be reached where there is a second fact to name', () => {
    const content = little({
      facts: hidden('fear', 'grief'),
      stages: garden,
      events: withEvents(naming),
      rules: [
        named('tell', [], { unlock: 'fear' }),
        named('again', [{ has: 'fear' }], { unlock: 'grief' }, { goTo: 'garden' }),
        back,
      ],
    });
    expect(found(content)).toEqual([]);
  });
  test('CHK-17: naming it twice is not possible, so it wins nothing', () => {
    const tell = named('tell', [], { unlock: 'fear' }, { add: 'trust', by: 3 });
    const content = little({ facts: hidden('fear'), events: withEvents(naming), rules: [tell] });
    expect(found(content)).toEqual([]);
  });
  test('CHK-17: as long as he does not admit it, it can be named again and again', () => {
    const content = little({
      facts: hidden('fear'),
      events: withEvents(naming),
      rules: [named('deflect', [], { add: 'trust', by: 2 }), rule('tell', 'gave_time', { unlock: 'fear' })],
    });
    expect(found(content)).toEqual([
      ['CHK-17', 'events.named_hidden_fact', ['named_hidden_fact', 'named_hidden_fact', 'named_hidden_fact']],
    ]);
  });
  test('the facts are kept only where a rule listens', () => {
    const listens = named('deflect', [], { add: 'trust', by: 1, ceiling: 5 });
    const tell = rule('tell', 'gave_time', { unlock: 'fear' });
    const visit = (...rules: Rule[]) =>
      checkScenario(little({ facts: hidden('fear'), events: withEvents(naming), rules: [tell, ...rules] }), ENGLISH);
    const silent = visit();
    const heard = visit(listens);
    expect([silent.ignored, heard.ignored]).toEqual([['fear'], []]);
    expect(heard.size).toBeGreaterThan(silent.size);
  });
});

test('a hidden fact cannot be named where there is none', () => {
  const content = little({
    events: withEvents(library('named_hidden_fact', 'system')),
    rules: [rule('named', 'named_hidden_fact', { goTo: 'inside' })],
  });
  expect(found(content)).toEqual([['CHK-12', 'rules.named']]);
});

describe('scenarios that cannot be walked', () => {
  test('TOO_COMPLEX: it stops at the limit, and still tells what it knows without the map', () => {
    const many = Array.from({ length: 18 }, (_, i) => ({ id: `own_${i}`, group: 'good' as const, own: true }));
    const content = little({
      events: withEvents(...many),
      rules: many.map(({ id }) => ({ ...rule(id, id, { add: 'trust', by: 1, ceiling: 5 }), once: true })),
      rubric: [],
    });
    const result = checkScenario(content, ENGLISH);
    expect(result).toMatchObject({ ok: false, size: 100_000 });
    expect(result.findings.map((one) => one.code)).toEqual(['TOO_COMPLEX', 'CHK-08']);
  });
  test('TOO_COMPLEX: wording that gives a fact away from the start is reported all the same', () => {
    const many = Array.from({ length: 18 }, (_, i) => ({ id: `own_${i}`, group: 'good' as const, own: true }));
    const content = little({
      facts: [{ id: 'fear', visibility: 'hidden', guardTerms: { en: ['fear'] } }],
      events: withEvents(...many),
      rules: many.map(({ id }) => ({ ...rule(id, id, { add: 'trust', by: 1, ceiling: 5 }), once: true })),
    });
    expect(found(words(content, { title: 'His fear' }))).toEqual([
      ['TOO_COMPLEX', 'rules'],
      ['CHK-11', 'text.en.title'],
    ]);
  });
  test('a scenario whose only fault is a rule that leads nowhere is not ok', () => {
    const result = checkScenario(little({ rules: [rule('lost', 'gave_time', { goTo: 'moon' })] }), ENGLISH);
    expect(result).toMatchObject({ ok: false, findings: [] });
    expect(result.broken).toHaveLength(1);
  });
  test('a rule that leads nowhere is given back beside the findings', () => {
    const content = words(little({ rules: [rule('lost', 'gave_time', { goTo: 'moon' })], rubric: [] }), {
      title: 'fear',
    });
    const result = checkScenario(
      { ...content, facts: [{ id: 'fear', visibility: 'hidden', guardTerms: { en: ['fear'] } }] },
      ENGLISH,
    );
    expect(result).toMatchObject({
      ok: false,
      size: 0,
      broken: [{ rule: 'lost', problem: 'no_such_stage', name: 'moon' }],
    });
    expect(result.findings.map((one) => one.code)).toEqual(['CHK-08', 'CHK-11']);
  });
  test('an empty draft', () => {
    const content: ScenarioContent = {
      ...{ meta: { topics: [], safetyCritical: true }, criteria: [], characters: [], facts: [], vars: [], stages: [] },
      ...{ events: [], rules: [], endings: [], rubric: [], perception: [], hints: [], text: {} },
    };
    expect(found(content)).toEqual([
      ['CHK-06', 'endings'],
      ['CHK-09', 'events.called_for_help'],
      ['CHK-18', 'endings'],
    ]);
  });
});

test('the largest scenario stays under the limit, with everything there is to look at', () => {
  const content = complete(largest);
  const secret = Object.fromEntries(largest.rules.map(({ id }) => [id, 'What fact 9, fact 8 and fact 0 are about']));
  const result = checkScenario(words(content, { because: secret }), ENGLISH);
  expect(result.size).toBe(95_838);
  expect(result.findings.filter((one) => one.code === 'CHK-11').length).toBeGreaterThan(5);
});

test('progress is a number that grows, and the result comes last', () => {
  const work = checkInSteps(complete(largest), ENGLISH);
  let last = 0;
  let step = work.next();
  let times = 0;
  for (; !step.done; step = work.next()) {
    expect(step.value).toBeGreaterThanOrEqual(last);
    last = step.value;
    times++;
  }
  expect(times).toBeGreaterThan(50);
  expect(step.value.size).toBe(last);
});

test('every finding has the level and the sentence of its code, and fits the contract', () => {
  for (const [code, , content] of BROKEN) {
    const [one] = checkScenario(content, ENGLISH).findings;
    expect(one).toMatchObject({ code, level: CHECKS[code].level, message: CHECKS[code].sentence });
  }
  expect(new Set([...BROKEN.map(([code]) => code), 'CHK-11', 'CHK-15', 'TOO_COMPLEX'])).toEqual(
    new Set(Object.keys(CHECKS)),
  );
});
