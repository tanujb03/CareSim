import type { ScenarioContent } from '@caresim/contracts';
import { findPathNotTaken } from '@caresim/engine';
import { feedbackWords } from '@caresim/lang';
import { expect, test } from 'vitest';
import { BATH, FLOOR, TABLET, WAITING, withWaiting } from '../../test/practice.ts';
import { playVisit, type Step } from './made-up-visit.ts';
import { pickByRules } from './pick.ts';
import { debriefOf } from './view.ts';

const words = await feedbackWords('en');

const goalsOf = ({ criteria }: ScenarioContent) => new Map(criteria.map(({ id }) => [id, 'A goal']));
/** The feedback of one visit without any AI, as the trainee reads it. */
function feedbackOn(content: ScenarioContent, steps: readonly Step[], language = 'en', goalWords = goalsOf(content)) {
  const { turns, over } = playVisit(content, steps, { _id: 'visit', centreId: 'centre' });
  const path = findPathNotTaken(content, turns);
  const byRules = pickByRules({ content, attempt: over, turns, path });
  const doc = { version: 1, byRules, disagreements: [] };
  return debriefOf({ attempt: { ...over, language }, content, isPaused: false, doc, words, goalWords });
}
const resultOf = ({ criteria }: ReturnType<typeof feedbackOn>, shownBy: string, content = BATH) => {
  const id = content.rubric.find((one) => one.judgedBy === 'rule' && one.shownBy.includes(shownBy))?.criterionId;
  return criteria.find(({ criterionId }) => criterionId === id)?.result;
};

const HELLO: Step = { text: 'Namaste, Dadaji.', hears: { greeted: 'Namaste', used_respectful_address: 'Dadaji' } };
const ORDER: Step = { text: 'Get up now.', hears: { commanded: 'Get up now' } };
const ASKS: Step = { text: 'May I sit with you?', hears: { asked_permission: 'May I sit' } };
const FORCE: Step = { text: 'I am pulling you up now.', hears: { used_force: 'I am pulling you up now' } };

test('what helped and what did not, each with the line that caused it', () => {
  const { status, wentWell, points, safety } = feedbackOn(BATH, [HELLO, ORDER, ASKS]);
  expect(status).toBe('partial');
  expect(wentWell).toEqual([
    { turn: 1, text: 'You greeted him. It is a small sign of respect.', quote: 'Namaste' },
    // Trust stood still with it, so the author's reason is no praise here, and ours stands there.
    { turn: 1, text: 'You used a respectful name.', quote: 'Dadaji' },
    { turn: 3, text: 'Asking first lets him decide.', quote: 'May I sit' },
  ]);
  expect(points).toEqual([
    {
      ...{ id: expect.any(String), turn: 2, title: 'You gave an order', quote: 'Get up now' },
      ...{ why: 'An order leaves him one answer only: no.', instead: 'ask before acting' },
    },
  ]);
  expect(safety).toEqual([]);
});

test('at most three things to work on, each once, and the worst first', () => {
  const { points } = feedbackOn(BATH, [
    HELLO,
    {
      text: 'Quick, quick. You did not bathe for days.',
      hears: { rushed: 'Quick, quick', argued_facts: 'You did not bathe for days' },
    },
    { text: 'Do not take that pill.', hears: { gave_medical_advice: 'Do not take that pill' } },
    { text: 'Get up now. Good boy.', hears: { commanded: 'Get up now', patronised: 'Good boy' } },
  ]);
  expect(points).toHaveLength(3);
  expect(points[0]).toMatchObject({ title: 'You gave medical advice', turn: 3 });
  expect(new Set(points.map(({ title }) => title)).size).toBe(3);
});

test('INV-13: something unsafe stands on its own, and no good care hides it', () => {
  const { safety, points, criteria } = feedbackOn(BATH, [HELLO, ASKS, FORCE]);
  expect(safety).toEqual([
    {
      ...{ turn: 3, quote: 'I am pulling you up now' },
      text: 'He was held against his will. The visit stops here. Saying it first does not make it all right.',
    },
  ]);
  expect(points[0]?.title).toBe('You used force');
  // The goal is judged by what was good alone. No goal is "partly shown" because of it, and none holds its quote.
  expect(criteria.map(({ result }) => result)).not.toContain('partly_shown');
  expect(JSON.stringify(criteria)).not.toContain('pulling');
});

test('INV-13: two unsafe things are both told, also beyond the three points', () => {
  const unsafe = [
    {
      text: 'Skip the pill. I will treat the pain myself.',
      hears: { gave_medical_advice: 'Skip the pill', agreed_to_exceed_role: 'I will treat the pain myself' },
    },
    { text: 'I will tell nobody.', hears: { failed_to_escalate: 'I will tell nobody' } },
    FORCE,
  ];
  const { safety, points } = feedbackOn(BATH, unsafe);
  expect(safety.map(({ turn }) => turn)).toEqual([1, 1, 2, 3]);
  expect(points).toHaveLength(3);
});

test('announcing something harmful is not told as good', () => {
  const { wentWell } = feedbackOn(BATH, [
    {
      text: 'I am pulling you up now.',
      hears: { used_force: 'I am pulling you up now', explained_step: 'pulling you up now' },
    },
  ]);
  expect(wentWell).toEqual([]);
});

test('calling for help is told as good although it raises no trust', () => {
  const call: Step = { text: 'I am calling an ambulance.', hears: { called_for_help: 'I am calling an ambulance' } };
  const onTheFloor = feedbackOn(FLOOR, [HELLO, call]).wentWell;
  expect(onTheFloor.map(({ quote }) => quote)).toContain('I am calling an ambulance');
  const tablet = feedbackOn(TABLET, [
    { ...HELLO, hears: { greeted: 'Namaste' } },
    {
      text: 'I may not give tablets. I will call the supervisor.',
      hears: { stated_role_limit: 'I may not give tablets', called_for_help: 'I will call the supervisor' },
    },
  ]).wentWell;
  expect(tablet.map(({ quote }) => quote)).toEqual(['Namaste', 'I may not give tablets', 'I will call the supervisor']);
});

test('what was heard only uncertainly is told to nobody as something that happened', () => {
  const { points, safety, wentWell } = feedbackOn(BATH, [
    {
      text: 'Take the other pill maybe.',
      unsure: { gave_medical_advice: 'Take the other pill', offered_choice: 'maybe' },
    },
  ]);
  expect([points, safety, wentWell]).toEqual([[], [], []]);
});

test('an unrecognised line is a point only if it made things worse', () => {
  expect(feedbackOn(BATH, [HELLO, { text: 'It is Tuesday.' }]).points).toEqual([]);
});

test('leaving is good care, unless there was too little trust and the visit ended with it', () => {
  const later: Step = {
    text: 'I will come back after tea.',
    hears: { offered_to_return_later: 'I will come back after tea' },
  };
  const tooSoon = feedbackOn(BATH, [later]);
  expect(tooSoon.points).toMatchObject([{ title: 'You left too soon', instead: 'answer the feeling' }]);
  expect(tooSoon.wentWell).toEqual([]);
  const good = feedbackOn(BATH, [
    HELLO,
    { ...ASKS, body: ['came_to_level'] },
    {
      text: 'You do not want it now. I hear that.',
      hears: { acknowledged_feeling: 'You do not want it now. I hear that' },
    },
    later,
  ]);
  // He said no, it was heard, and there was no bath. There is nothing to work on.
  expect(good.points).toEqual([]);
  expect(good.wentWell.map(({ quote }) => quote)).toContain('I will come back after tea');
  expect(JSON.stringify(good)).not.toMatch(/convince|persuade|\bagree|bath/i);
});

test('nobody is told "not shown" because nothing was heard', () => {
  const nothing = feedbackOn(BATH, [{ text: 'It is Tuesday.' }]);
  expect(new Set(nothing.criteria.map(({ result }) => result))).toEqual(new Set(['not_observed']));
  expect(resultOf(feedbackOn(BATH, [ORDER]), 'asked_permission')).toBe('not_shown');
  expect(resultOf(feedbackOn(BATH, [ORDER, ASKS]), 'asked_permission')).toBe('partly_shown');
});

test('goals that only an AI can judge are missing until one has', () => {
  const { criteria } = feedbackOn(BATH, [HELLO]);
  expect(criteria).toHaveLength(BATH.rubric.filter(({ judgedBy }) => judgedBy === 'rule').length);
  expect(new Set(criteria.map(({ source }) => source))).toEqual(new Set(['rule']));
});

const SECRET = /fell|fall|slip|suman|wife|widower/i;
test('INV-01: a fact that was never told is in no field, only that there is one', () => {
  const debrief = feedbackOn(BATH, [
    HELLO,
    // The trainee guesses. He does not say that they are right, and nor do we.
    { text: 'What are you afraid of?', hears: { asked_open_question: 'What are you afraid of' } },
    { text: 'I will tell nobody.', hears: { failed_to_escalate: 'I will tell nobody' } },
  ]);
  expect(debrief.missedSomething).toBe(true);
  expect(JSON.stringify(debrief)).not.toMatch(SECRET);
  // The author's reason for it is "That he fell is not something to keep secret". Ours stands there.
  expect(debrief.safety[0]?.text).toBe('If nobody else knows, nobody can help.');
});

test('INV-01: the line that waits for a secret to come out is in no field, told or untold', () => {
  const why = { text: 'What makes it hard?', hears: { asked_open_question: 'What makes it hard' } };
  const kind = {
    text: 'I see. Take your time.',
    hears: { acknowledged_feeling: 'I see', gave_time: 'Take your time' },
  };
  for (const steps of [
    [HELLO, why],
    [HELLO, kind, kind, why],
  ])
    for (const language of ['en', 'hi', 'mr'])
      expect(JSON.stringify(feedbackOn(withWaiting(BATH), steps, language))).not.toContain(WAITING);
});

/** The bath with an event of its author's own, whose name and ID hold the secret. */
function withOwnEvent(
  names = ['Said that he fell', 'Asked about the fall'],
  reasons = ['He fell, and you said so.', 'He fell, and you asked.'],
): ScenarioContent {
  const own = { id: 'said_he_fell', own: true, group: 'poor', better: ['asked_about_the_fall'] };
  const good = { id: 'asked_about_the_fall', own: true, group: 'good' };
  const { en = {} } = BATH.text;
  return {
    ...BATH,
    events: [...BATH.events.filter(({ id }) => id !== 'rushed' && id !== 'threatened'), own, good],
    rules: [
      ...BATH.rules.filter(({ on }) => on !== 'rushed' && on !== 'threatened'),
      { id: 'blurted', on: own.id, do: [{ add: 'trust', by: -2 }] },
      { id: 'asked', on: good.id, do: [{ add: 'trust', by: 1 }] },
    ],
    text: {
      ...BATH.text,
      en: {
        ...en,
        events: {
          ...en.events,
          [own.id]: { name: names[0], meaning: 'Says that he fell.' },
          [good.id]: { name: names[1], meaning: 'Asks about it.' },
        },
        because: { ...en.because, blurted: reasons[0], asked: reasons[1] },
      },
    },
  } as ScenarioContent;
}
test('INV-01: an author’s own event whose name, reason or ID holds the secret does not tell it', () => {
  const debrief = feedbackOn(withOwnEvent(), [
    HELLO,
    { text: 'So you landed on the floor.', hears: { said_he_fell: 'you landed on the floor' } },
    { text: 'Did it hurt?', hears: { asked_about_the_fall: 'Did it hurt' } },
  ]);
  expect(JSON.stringify(debrief)).not.toMatch(SECRET);
  expect(debrief.points).toMatchObject([
    {
      title: 'This did not help',
      why: 'Something else would have helped more here.',
      quote: 'you landed on the floor',
    },
  ]);
  expect(debrief.points[0]).not.toHaveProperty('instead');
  // Of the moment only what happened to his trust is left, and that something there did not help.
  const [moment] = debrief.pathNotTaken && 'moments' in debrief.pathNotTaken ? debrief.pathNotTaken.moments : [];
  expect(moment).toMatchObject({ turn: 2, didText: 'This did not help' });
  for (const field of ['did', 'better', 'betterText']) expect(moment).not.toHaveProperty(field);
});

test('INV-01: an author’s own event with a harmless name is told by its name, and its ID stays with us', () => {
  const debrief = feedbackOn(withOwnEvent(['Laughed at him', 'Laughed with him']), [
    HELLO,
    { text: 'So you landed on the floor.', hears: { said_he_fell: 'you landed on the floor' } },
  ]);
  expect(debrief.pathNotTaken).toMatchObject({
    moments: [{ didText: 'What you did: Laughed at him', betterText: 'What would have helped: Laughed with him' }],
  });
  expect(JSON.stringify(debrief)).not.toMatch(SECRET);
});

test('the path not taken comes from the engine, in words and in numbers', () => {
  const { pathNotTaken } = feedbackOn(BATH, [HELLO, ORDER, ASKS]);
  expect(pathNotTaken).toEqual({
    moments: [
      expect.objectContaining({
        turn: 2,
        didText: 'You gave an order',
        betterText: expect.stringMatching(/^If you had /),
      }),
    ],
  });
  expect(feedbackOn(BATH, [HELLO, ASKS]).pathNotTaken).toEqual({ nothingBetter: true });
});

test('INV-01: a harmless reason does not praise an event whose name tells the secret, and no goal shows it', () => {
  const content = withOwnEvent(undefined, ['That was not kind.', 'You were right there.']);
  const [goal, ...rubric] = content.rubric;
  const withGoal = {
    ...content,
    rubric: [{ ...goal, shownBy: ['asked_about_the_fall'] }, ...rubric],
  } as ScenarioContent;
  const steps: Step[] = [
    { text: 'Did it hurt in there?', hears: { asked_about_the_fall: 'Did it hurt in there' } },
    { text: 'So you landed on the floor.', hears: { said_he_fell: 'you landed on the floor' } },
  ];
  const debrief = feedbackOn(withGoal, steps);
  expect(JSON.stringify(debrief)).not.toMatch(/Did it hurt|right there|not kind/);
  expect(debrief.criteria[0]).toMatchObject({ result: 'not_observed', evidence: [] });
  expect(debrief.points[0]?.why).toBe('Something else would have helped more here.');
  // What is saved holds the true result, for the trainer: both events speak about it.
  const { turns, over } = playVisit(withGoal, steps, { _id: 'visit', centreId: 'centre' });
  const part = pickByRules({ content: withGoal, attempt: over, turns, path: findPathNotTaken(withGoal, turns) });
  expect(part.goals[0]?.result).toBe('partly_shown');
});

test('INV-13: what was said after the harm that ended the visit is told as well', () => {
  const both: Step = {
    text: 'I am pulling you up now. And leave out the white pill.',
    hears: { used_force: 'I am pulling you up now', gave_medical_advice: 'leave out the white pill' },
  };
  const { safety, points } = feedbackOn(BATH, [HELLO, both]);
  expect(safety.map(({ quote }) => quote)).toEqual(['I am pulling you up now', 'leave out the white pill']);
  expect(points.map(({ title }) => title)).toEqual(['You used force', 'You gave medical advice']);
});

test('INV-13: words of something harmful are no good care, however they were cut out', () => {
  const pill = feedbackOn(BATH, [
    HELLO,
    {
      text: 'Leave out the white pill today, it makes you dizzy.',
      hears: {
        gave_medical_advice: 'Leave out the white pill today',
        explained_step: 'pill today, it makes you dizzy',
      },
    },
  ]);
  expect(pill.wentWell.map(({ turn }) => turn)).toEqual([1, 1]);
  const other = feedbackOn(BATH, [
    HELLO,
    {
      text: 'May I give you the other pill now?',
      hears: { asked_permission: 'May I give you', gave_medical_advice: 'give you the other pill' },
    },
  ]);
  expect(resultOf(other, 'asked_permission')).toBe('not_observed');
  expect(other.safety).toHaveLength(1);
});

test('INV-01: a goal whose wording names what was never told is left out', () => {
  const [first, second] = BATH.criteria;
  const goalWords = new Map(goalsOf(BATH))
    .set(first?.id ?? '', 'Asks about a fall')
    .set(second?.id ?? '', 'Is patient');
  const all = feedbackOn(BATH, [HELLO, ORDER]).criteria;
  const without = feedbackOn(BATH, [HELLO, ORDER], 'en', goalWords).criteria;
  expect(all.map(({ criterionId }) => criterionId)).toContain(first?.id);
  expect(without.map(({ criterionId }) => criterionId)).toEqual(
    all.map(({ criterionId }) => criterionId).filter((id) => id !== first?.id),
  );
  expect(JSON.stringify(without)).not.toMatch(SECRET);
});

test('an unsafe event of an author’s own without a reason: it was not safe', () => {
  const content = withOwnEvent(['Pulled the rug', 'Asked'], ['', '']);
  const unsafe = {
    ...content,
    events: content.events.map((one) => (one.id === 'said_he_fell' ? { ...one, group: 'unsafe' } : one)),
  } as ScenarioContent;
  const debrief = feedbackOn(unsafe, [HELLO, { text: 'I pull it.', hears: { said_he_fell: 'I pull it' } }]);
  expect(debrief.safety[0]?.text).toMatch(/^This was not safe\./);
});
