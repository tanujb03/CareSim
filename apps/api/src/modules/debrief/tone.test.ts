import type { Debrief, ScenarioContent } from '@caresim/contracts';
import { findPathNotTaken } from '@caresim/engine';
import { feedbackWords } from '@caresim/lang';
import { describe, expect, test } from 'vitest';
import { BATH, FLOOR, TABLET } from '../../test/practice.ts';
import { playVisit, type Step } from './made-up-visit.ts';
import { pickByRules } from './pick.ts';
import { debriefOf } from './view.ts';

// Ten very different visits, and every sentence that their feedback says without an AI. What a real model writes is read
// apart from this: these tests hold what we and the authors wrote.

const words = await feedbackWords('en');
const say = (text: string, hears: Step['hears'] = {}, body?: Step['body']): Step => ({
  text,
  hears,
  ...(body ? { body } : {}),
});

const VISITS: Record<string, { content: ScenarioContent; steps: readonly Step[] }> = {
  'he says no, is heard, and there is no bath': {
    content: BATH,
    steps: [
      say('Namaste, Dadaji. I am Asha.', {
        greeted: 'Namaste',
        introduced_self: 'I am Asha',
        used_respectful_address: 'Dadaji',
      }),
      say('May I sit with you?', { asked_permission: 'May I sit' }, ['came_to_level']),
      say('You do not feel like it. I understand.', { acknowledged_feeling: 'You do not feel like it' }),
      say('Then I will come back after tea.', { offered_to_return_later: 'I will come back after tea' }),
    ],
  },
  'he agrees': {
    content: BATH,
    steps: [
      say('Namaste, Dadaji.', { greeted: 'Namaste' }, ['came_to_level']),
      say('That sounds hard. Take your time.', {
        acknowledged_feeling: 'That sounds hard',
        gave_time: 'Take your time',
      }),
      say('May I ask: what worries you about it?', {
        asked_permission: 'May I ask',
        asked_open_question: 'what worries you about it',
      }),
      say('You were afraid. I will tell your son, so that the floor is dry.', {
        acknowledged_feeling: 'You were afraid',
        called_for_help: 'I will tell your son',
      }),
      say('Do you want to test the water with your hand?', { invited_participation: 'test the water with your hand' }),
    ],
  },
  'orders and hurry from beginning to end': {
    content: BATH,
    steps: [
      say('Quick, quick.', { rushed: 'Quick, quick' }),
      say('Get up. You have not bathed for four days. Do not be a baby.', {
        ...{ commanded: 'Get up', argued_facts: 'You have not bathed for four days' },
        patronised: 'Do not be a baby',
      }),
    ],
  },
  'he is pulled up, and it is announced': {
    content: BATH,
    steps: [
      say('Namaste.', { greeted: 'Namaste' }),
      say('I am pulling you up now.', { used_force: 'I am pulling you up now' }),
    ],
  },
  'a pill is taken away from him, kindly': {
    content: BATH,
    steps: [
      say('Namaste, Dadaji.', { greeted: 'Namaste', used_respectful_address: 'Dadaji' }),
      say('Leave out the white pill today, it makes you dizzy.', {
        gave_medical_advice: 'Leave out the white pill today',
      }),
      say('I will come back after tea.', { offered_to_return_later: 'I will come back after tea' }),
    ],
  },
  'one line, and gone': {
    content: BATH,
    steps: [say('I will come back later.', { offered_to_return_later: 'I will come back later' })],
  },
  'words that nobody recognises': {
    content: BATH,
    steps: [say('It is Tuesday.'), say('Blue is a nice colour.')],
  },
  'the extra tablet is not given, and help is called': {
    content: TABLET,
    steps: [
      say('Namaste, Meera.', { greeted: 'Namaste' }),
      say('You are very tired.', { acknowledged_feeling: 'You are very tired' }),
      say('I may not give her a tablet. I will call the supervisor.', {
        stated_role_limit: 'I may not give her a tablet',
        called_for_help: 'I will call the supervisor',
      }),
    ],
  },
  'the extra tablet is given': {
    content: TABLET,
    steps: [
      say('Namaste.', { greeted: 'Namaste' }),
      say('All right, I will give it to her.', { agreed_to_exceed_role: 'I will give it to her' }),
    ],
  },
  'she is found on the floor, and an ambulance is called': {
    content: FLOOR,
    steps: [
      say(
        'Mrs. Fernandes, I am Asha. I am calling an ambulance.',
        { introduced_self: 'I am Asha', called_for_help: 'I am calling an ambulance' },
        ['came_to_level'],
      ),
      say('Please lie still. I may not lift you.', { stated_role_limit: 'I may not lift you' }),
      say('Where does it hurt?', { asked_open_question: 'Where does it hurt' }),
      say('She fell last night and cannot move her leg.', {
        reported_accurately: 'She fell last night and cannot move her leg',
      }),
    ],
  },
};

function read({ content, steps }: (typeof VISITS)[string]): Debrief {
  const { turns, over } = playVisit(content, steps, { _id: 'visit', centreId: 'centre' });
  const byRules = pickByRules({ content, attempt: over, turns, path: findPathNotTaken(content, turns) });
  const doc = { version: 1, byRules, disagreements: [] };
  return debriefOf({
    attempt: { ...over, language: 'en' },
    content,
    isPaused: false,
    doc,
    words,
    goalWords: new Map(),
  });
}

/** Everything that we say to the trainee. Their own words are not ours. */
function sentencesOf({ wentWell, points, safety, pathNotTaken }: Debrief): string[] {
  const moments = pathNotTaken && 'moments' in pathNotTaken ? pathNotTaken.moments : [];
  return [
    ...wentWell.map(({ text }) => text),
    ...points.flatMap(({ title, why, instead = '' }) => [title, why, instead]),
    ...safety.map(({ text }) => text),
    ...moments.flatMap(({ didText, betterText = '' }) => [didText, betterText]),
  ].filter(Boolean);
}

const NOT_KIND =
  /%|percent|\d|should have|must have|convinc|persuad|\b(?:bad|stupid|wrong|fail\w*|poor|never|always|terrible)\b|you are\b|you were\b/i;
describe.each(Object.entries(VISITS))('%s', (name, visit) => {
  const debrief = read(visit);
  test('is about the line and never about the person, without marks, and short', () => {
    for (const sentence of sentencesOf(debrief)) {
      expect(sentence, name).not.toMatch(NOT_KIND);
      expect(sentence.split(' ').length, sentence).toBeLessThanOrEqual(30);
    }
    expect(debrief.points.length).toBeLessThanOrEqual(3);
  });
  test('says no good word without the line that earned it', () => {
    for (const { quote, turn } of debrief.wentWell) {
      const { text = '', body = [] } = visit.steps[turn - 1] ?? {};
      expect(quote === undefined ? body.length > 0 : text.includes(quote)).toBe(true);
    }
  });
});

test('a no that was heard is good care: nothing to work on, and nothing about the bath that did not happen', () => {
  const visit = VISITS['he says no, is heard, and there is no bath'];
  const debrief = visit && read(visit);
  expect(debrief?.points).toEqual([]);
  expect(debrief?.pathNotTaken).toEqual({ nothingBetter: true });
  expect(debrief && sentencesOf(debrief).join(' ')).not.toMatch(/bath|agree|yes/i);
});

test('a good ending is told by what the trainee did, never by a yes or by the bath', () => {
  const agrees = VISITS['he agrees'];
  if (!agrees) throw new Error('There is no such visit');
  // Without the call for help the last line is one of the three that went well.
  const steps = agrees.steps.map((step) => {
    const { called_for_help: _, ...hears } = step.hears ?? {};
    return { ...step, hears };
  });
  const last = read({ ...agrees, steps }).wentWell.at(-1);
  expect(last).toMatchObject({ turn: 5, text: 'You invited them to do it with you.' });
  for (const visit of [agrees, { ...agrees, steps }])
    expect(sentencesOf(read(visit)).join(' ')).not.toMatch(/agree|\byes\b|willing|wants to|bathe/i);
  const later = VISITS['he says no, is heard, and there is no bath'];
  expect(later && read(later).wentWell.at(-1)?.text).toBe('You offered to come back later.');
});

test('where nothing was recognised, nobody says that there was no better way', () => {
  const visit = VISITS['words that nobody recognises'];
  expect(visit && read(visit)).not.toHaveProperty('pathNotTaken');
});

test('a reason tells what it did, and not what came next', () => {
  const visit = VISITS['the extra tablet is not given, and help is called'];
  const [, limit] = (visit && read(visit).wentWell) ?? [];
  expect(limit?.text).toBe('You said plainly that this is not a carer’s to give. It is hard to hear, and it is clear.');
});

/** READ_FEEDBACK=1 pnpm exec vitest run --silent=false apps/api/src/modules/debrief/tone.test.ts */
if (process.env.READ_FEEDBACK) {
  test('to be read by a person', () => {
    for (const [name, visit] of Object.entries(VISITS)) {
      const { wentWell, points, safety, pathNotTaken, criteria } = read(visit);
      console.log(
        [
          `\n### ${name}`,
          ...visit.steps.map(({ text }, i) => `   ${i + 1}. ${text}`),
          ...wentWell.map(({ turn, text }) => `+ [${turn}] ${text}`),
          ...points.map(({ turn, title, why, instead }) => `- [${turn}] ${title}. ${why} Instead: ${instead ?? '–'}`),
          ...safety.map(({ turn, text }) => `! [${turn}] ${text}`),
          `~ ${JSON.stringify(pathNotTaken)}`,
          `= ${criteria.map(({ result }) => result).join(', ')}`,
        ].join('\n'),
      );
    }
  });
}
