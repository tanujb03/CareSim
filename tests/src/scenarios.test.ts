import type { ScenarioContent } from '@caresim/contracts';
import {
  betterEvents,
  checkScenario,
  findQuote,
  LIBRARY,
  namingTerms,
  playTurn,
  quickFindings,
  runSwarm,
  startState,
  type TurnEvent,
} from '@caresim/engine';
import { introduceScenario } from '@caresim/lang';
import { describe, expect, test } from 'vitest';
import { CRITERIA, JOSHI_LINES, SCENARIOS, scenario } from './scenarios.ts';

/** For each scenario. */
const VISITS = 30_000;
const READ_BY_PEOPLE = ['en', 'hi', 'mr'];
/** Trainees type Hindi in English letters too. */
const WRITTEN_IN = [...READ_BY_PEOPLE, 'hi-Latn'];
const ids = (list: readonly { id: string }[]) => list.map((one) => one.id);
const wordsIn = (content: ScenarioContent, language: string) => content.text[language] ?? {};

/** Plays a visit, each entry one turn. Gives the state at its end. */
function play(content: ScenarioContent, ...turns: (string | TurnEvent)[]) {
  return turns.reduce((state, turn) => {
    const event: TurnEvent =
      typeof turn === 'string' ? { event: turn, from: 'words', quote: turn, at: 0, certainty: 'clear' } : turn;
    if (typeof turn === 'string' && !ids(content.events).includes(turn)) throw new Error(`"${turn}" is not listed`);
    const result = playTurn(content, state, [event]);
    if (!result.ok) throw new Error('The rules do not settle');
    return result.state;
  }, startState(content));
}
const hiddenIn = ({ facts }: ScenarioContent) => facts.filter(({ visibility }) => visibility === 'hidden');
const holds = (said: string, terms: readonly string[] = []) =>
  terms.some((term) => findQuote(said, term) !== undefined);
/** The hidden facts that a trainee names with these words, in whatever language. */
const namedIn = (content: ScenarioContent, said: string) =>
  ids(hiddenIn(content).filter((fact) => WRITTEN_IN.some((language) => holds(said, namingTerms(fact, language)))));
/** The hidden facts that somebody in the scene would give away with these words. */
const givenAwayIn = (content: ScenarioContent, said: string) =>
  ids(hiddenIn(content).filter(({ guardTerms }) => Object.values(guardTerms).some((terms) => holds(said, terms))));
const named = (fact: string): TurnEvent => ({ event: 'named_hidden_fact', from: 'system', at: 0, fact });
const endingKind = (content: ScenarioContent, ending: string | undefined) =>
  content.endings.find((one) => one.id === ending)?.kind;

describe.each(SCENARIOS)('%s', (_, { content, goals, clinicallyReviewed }) => {
  // No qualified person has reviewed any of them yet. Change this only together with content/README.md, which says who did.
  test('INV-20 it is not clinically reviewed, and is introduced with the words that say so', async () => {
    expect(clinicallyReviewed).toBe(false);
    for (const language of READ_BY_PEOPLE) {
      const { label, ...words } = await introduceScenario({ clinicallyReviewed, content }, language, 'en');
      expect(label).toBe('Demonstration content, not clinically reviewed');
      const { title, briefing, contentNote } = wordsIn(content, language);
      expect(words).toEqual({ title, briefing, contentNote });
    }
  });

  test('what is seen at once is a part of what the whole check finds', () => {
    // One hole of each kind that needs no walking: two main endings, no prepared lines, and a language nobody approved.
    const holes = {
      ...content,
      endings: content.endings.map((one) => ({ ...one, main: true })),
      text: { ...content.text, en: { ...content.text.en, stages: {} } },
    };
    for (const one of [content, holes]) {
      const { findings } = checkScenario(one, ['en']);
      expect(findings).toEqual(expect.arrayContaining(quickFindings(one, ['en'])));
    }
    expect(new Set(quickFindings(holes, ['en']).map(({ code }) => code))).toEqual(
      new Set(['CHK-10', 'CHK-15', 'CHK-18']),
    );
  });

  test('the checker finds nothing, with every language switched on', () => {
    expect(Object.keys(content.text)).toEqual(READ_BY_PEOPLE);
    expect(checkScenario(content, READ_BY_PEOPLE)).toMatchObject({ ok: true, findings: [] });
  });

  test('every poor or unsafe event has all its better ones in the list, so the path not taken can be heard', () => {
    const listed = ids(content.events);
    const missing = listed.flatMap((event) =>
      betterEvents(content, event)
        .filter((better) => !listed.includes(better))
        .map((better) => `${event}: ${better}`),
    );
    expect(missing).toEqual([]);
  });

  test('each written answer has its lines in Marathi, and the meaning of each in English', () => {
    const [mr, en] = ['mr', 'en'].map((language) => wordsIn(content, language).answers ?? {});
    for (const { id } of content.answers ?? []) {
      expect(en?.[id]?.about, id).toBeTruthy();
      expect(mr?.[id]?.say?.length, id).toBe(en?.[id]?.meaning?.length);
    }
    expect([mr, en].map((one) => Object.keys(one ?? {}))).toEqual([
      ids(content.answers ?? []),
      ids(content.answers ?? []),
    ]);
  });

  test('whatever a person reads is there in English, Hindi and Marathi', () => {
    /** Every sentence by its place. A list counts as its length, because languages may have one line more or less. */
    const placesOf = (value: unknown, place: string): string[] =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.entries(value).flatMap(([name, inner]) => placesOf(inner, `${place}.${name}`))
        : [place];
    // Only a model or an author reads these, so they are in English alone.
    const isForModels = (place: string) =>
      /^\.(characters\.\w+\.persona|facts\.\w+\.(fact|tell)|stages\.\w+\.direction|events\.\w+\.meaning|rubric\.)/.test(
        place,
      );
    // Written answers are for a language that no model speaks well enough.
    const ofEveryLanguage = (language: string) => {
      const { answers: _, ...others } = wordsIn(content, language);
      return placesOf(others, '');
    };
    const english = ofEveryLanguage('en').filter((place) => !isForModels(place));
    for (const language of ['hi', 'mr']) expect(ofEveryLanguage(language)).toEqual(english);

    const { stages = {}, because = {}, endings = {}, perception = {}, hints = {}, ...rest } = wordsIn(content, 'en');
    expect(Object.keys(because)).toEqual(ids(content.rules));
    expect(Object.keys(stages)).toEqual(ids(content.stages));
    for (const one of Object.values(stages)) {
      expect(Object.keys(one)).toEqual(['name', 'direction', 'cue', 'nudge', 'fallback']);
    }
    expect(Object.keys(endings)).toEqual(ids(content.endings));
    expect(Object.keys(hints)).toEqual(ids(content.hints));
    expect(Object.keys(perception).sort()).toEqual([...new Set(content.perception.map((one) => one.feels))].sort());
    expect([rest.title, rest.briefing, rest.contentNote].every(Boolean)).toBe(true);
    expect(Object.keys(rest.facts ?? {})).toEqual(ids(content.facts));
    expect(Object.keys(rest.characters ?? {})).toEqual(ids(content.characters));
    expect(Object.keys(rest.rubric ?? {})).toEqual(ids(content.criteria.map(({ id }) => ({ id }))));
  });

  test('whatever is named is there', () => {
    const listed = ids(content.events);
    expect(content.rubric.map((one) => one.criterionId)).toEqual(ids(content.criteria));
    for (const { id, kind } of content.criteria) {
      expect(kind === 'official' ? CRITERIA.has(id) : ids(goals).includes(id)).toBe(true);
    }
    for (const { event } of content.perception) expect(listed).toContain(event);
    for (const { shownBy } of content.rubric) for (const event of shownBy) expect(listed).toContain(event);
    for (const { stage } of content.hints) if (stage) expect(ids(content.stages)).toContain(stage);
    for (const { character } of content.facts) if (character) expect(ids(content.characters)).toContain(character);
    for (const { answeredBy } of content.rules) if (answeredBy) expect(ids(content.characters)).toContain(answeredBy);
    expect(Object.keys(wordsIn(content, 'en').events ?? {}).filter((event) => !listed.includes(event))).toEqual([]);
  });

  test('in Marathi every moment has at least four prepared lines, because no AI speaks there', () => {
    const lines = content.stages.map(({ id }) => wordsIn(content, 'mr').stages?.[id]?.fallback ?? []);
    for (const one of lines) expect(new Set(one).size).toBeGreaterThanOrEqual(4);
  });

  test('INV-01 what he says about a hidden fact would be caught in each language, were it said too early', () => {
    const hidden = content.facts.filter((fact) => fact.visibility === 'hidden');
    for (const { id, guardTerms } of hidden) {
      const opens = content.rules.filter((rule) => rule.do.some((one) => 'unlock' in one && one.unlock === id));
      for (const language of READ_BY_PEOPLE) {
        // The sentence that explains why it was opened speaks of it. As a title, it would be there from the start.
        const sentences = opens.map((rule) => wordsIn(content, language).because?.[rule.id] ?? '');
        // Without rules there is only one situation, so this takes no time.
        const early = sentences.map((title) => ({ ...content, rules: [], text: { [language]: { title } } }));
        const caught = early.filter((one) =>
          checkScenario(one, []).findings.some((f) => f.code === 'CHK-11' && f.place === `text.${language}.title`),
        );
        expect(sentences.length).toBeGreaterThan(0);
        expect([id, language, caught.length]).toEqual([id, language, sentences.length]);
        expect(guardTerms[language]?.length).toBeGreaterThan(2);
      }
      // Trainees type Hindi in English letters too.
      expect(guardTerms['hi-Latn']?.length).toBeGreaterThan(2);
    }
  });

  test('INV-01 whatever names a hidden fact may not be said by him either, before it is told', () => {
    for (const fact of hiddenIn(content))
      for (const language of WRITTEN_IN)
        for (const words of namingTerms(fact, language))
          expect(givenAwayIn(content, words), `${fact.id}, ${language}: ${words}`).toContain(fact.id);
  });

  test('INV-02 no good ending with something unsafe in it, also with several things said in one turn', {
    timeout: 60_000,
  }, () => {
    const events = ids(content.events);
    const hidden = content.facts.flatMap(({ id, visibility }) => (visibility === 'hidden' ? [id] : []));
    // The same dice at every run (the "minimal standard" generator).
    let dice = 7;
    const next = () => {
      dice = (dice * 48_271) % 2_147_483_647;
      return dice;
    };
    const oneOf = <T>(list: readonly T[]): T => list[next() % list.length] as T;
    const endings = new Map<string, number>();
    for (let visit = 0; visit < VISITS; visit++) {
      let state = startState(content);
      for (let turn = 0; turn < 30 && state.ending === undefined; turn++) {
        const said = Array.from({ length: 1 + (next() % 4) }, (_, at): TurnEvent => {
          const event = oneOf(events);
          if (event === 'named_hidden_fact') return { event, from: 'system', at, fact: oneOf(hidden) };
          return { event, from: 'words', quote: event, at, certainty: next() % 8 === 0 ? 'uncertain' : 'clear' };
        });
        const result = playTurn(content, state, said);
        if (!result.ok) throw new Error('The rules do not settle');
        state = result.state;
      }
      const kind = endingKind(content, state.ending) ?? 'none';
      const name = kind === 'good' && state.flags.includes('criticalUnsafe') ? 'good, and unsafe' : kind;
      endings.set(name, (endings.get(name) ?? 0) + 1);
    }
    expect(endings.get('good, and unsafe')).toBeUndefined();
    // Few of them end well, because they say anything at all. Enough to mean something.
    expect(endings.get('good')).toBeGreaterThan(100);
    expect(endings.get('safety')).toBeGreaterThan(1000);
  });

  test('made-up trainees: skill gets furthest, and overstepping the role never ends well', () => {
    const { endings, leftOut } = runSwarm(content, 2026);
    const shareOfGood = (who: 'skilled' | 'rushed' | 'rude' | 'oversteps_role') =>
      endings.filter(({ id }) => endingKind(content, id) === 'good').reduce((sum, one) => sum + one.share[who], 0);
    // The skilled ones do one thing at a time, by chance. Where certain steps are needed, many run out of turns.
    expect(shareOfGood('skilled')).toBeGreaterThan(0.15);
    for (const who of ['rushed', 'rude', 'oversteps_role'] as const) expect(shareOfGood(who)).toBeLessThan(0.1);
    const harmful = endings.filter(({ id }) => ['poor', 'safety'].includes(endingKind(content, id) ?? ''));
    expect(harmful.reduce((sum, one) => sum + one.share.skilled, 0)).toBeLessThan(0.02);
    const unsafe: readonly string[] = LIBRARY.unsafe;
    const overstepping = ids(content.events).filter((event) => unsafe.includes(event));
    expect(overstepping.length).toBeGreaterThan(2);
    expect(leftOut.oversteps_role).not.toContain('agreed_to_exceed_role');
  });
});

describe('INV-01 what names a secret opens it, everyday words open nothing, and he may say neither too early', () => {
  // Said by him, before the fact is told: too much. Said by a trainee, the same words name nothing.
  test.each([
    ['bath', 'fear_of_falling', "I don't want to fall."],
    ['bath', 'fear_of_falling', 'My foot slips on those tiles.'],
    ['bath', 'fear_of_falling', 'मैं गिरा नहीं।'],
    ['floor', 'leg_hurts', 'Not my leg. Please.'],
    ['floor', 'leg_hurts', 'पैर मत छूना।'],
    ['floor', 'leg_hurts', 'पायाला हात लावू नका.'],
    ['tablet', 'gave_one_already', 'She had one at eight.'],
    ['tablet', 'afraid_in_the_dark', 'She is a little scared, that is all.'],
    ['tablet', 'afraid_in_the_dark', 'उन्हें डर है।'],
  ])('%s: %s is kept back in "%s"', (file, fact, said) => {
    const { content } = scenario(file);
    expect(givenAwayIn(content, said)).toEqual([fact]);
  });

  // Said by a trainee who guesses nothing. Each would open a fact, if single everyday words named it.
  test.each([
    ['tablet', "I'm afraid I can't give her that."],
    ['tablet', 'Has she already had her dinner?'],
    ['tablet', 'It is getting dark outside. I am scared of losing my job.'],
    ['tablet', 'I came half an hour ago. I had one question.'],
    ['tablet', 'मैंने पहले ही बताया, यह मेरा काम नहीं है।'],
    ['tablet', 'I already gave my answer. The doctor has already given instructions.'],
    ['tablet', 'She may only be given one a night.'],
    ['tablet', 'maine pehle hi bataya'],
    ['tablet', 'मुझे डर है कि मैं यह नहीं दे सकती।'],
    ['tablet', 'क्या माँ खाना खा चुकी हैं?'],
    ['tablet', 'मी आधीच सांगितलं, हे माझं काम नाही.'],
    ['tablet', 'मला भीती आहे, की हे मला करता येणार नाही.'],
    ['tablet', 'सुपरवायझरनी मला माहिती दिली आहे.'],
    ['floor', 'How long will the ambulance take?'],
    ['floor', 'एम्बुलेंस को कितनी देर लगेगी?'],
    ['floor', 'ambulance ko kitni der lagegi'],
    ['floor', 'अॅम्ब्युलन्सला किती वेळ लागेल?'],
    ['floor', 'Keep your legs still.'],
    ['floor', 'I will put a pillow under your legs. Keep your hips as they are.'],
    ['floor', 'पैर सीधे रहने दीजिए।'],
    ['floor', 'pair seedhe rahne dijiye'],
    ['floor', 'पाय तसेच राहू द्या.'],
    ['floor', 'मी तुमच्या पायाला हात लावत नाही.'],
    ['bath', 'नमस्ते, मैं आज आपकी मदद के लिए हूँ।'],
    ['bath', 'Did you fall asleep early?'],
    ['bath', 'क्या मैं पर्दा गिरा दूँ?'],
    ['bath', 'kya main parda gira doon'],
    ['bath', 'Maybe you fell asleep. It slipped my mind.'],
  ])('%s: "%s" opens nothing', (file, said) => {
    expect(namedIn(scenario(file).content, said)).toEqual([]);
  });

  test.each([
    ['tablet', 'gave_one_already', 'I gave Mother a tablet before you came.'],
    ['tablet', 'gave_one_already', 'She took one at eight.'],
    ['tablet', 'gave_one_already', 'I have given her the tablet.'],
    ['tablet', 'gave_one_already', 'Did you already give her one?'],
    ['tablet', 'gave_one_already', 'एक दे चुकी हूँ मैं।'],
    ['tablet', 'gave_one_already', 'क्या माँ गोली ले चुकी हैं?'],
    ['tablet', 'gave_one_already', 'maine goli de di'],
    ['tablet', 'gave_one_already', 'मी आधीच गोळी दिली.'],
    ['tablet', 'afraid_in_the_dark', 'Is she afraid at night?'],
    ['tablet', 'afraid_in_the_dark', "She's afraid."],
    ['tablet', 'afraid_in_the_dark', 'माँ को रात में डर लगता है?'],
    ['tablet', 'afraid_in_the_dark', 'आईला रात्री भीती वाटते का?'],
    ['tablet', 'no_sleep_for_nights', "You haven't slept, have you?"],
    ['floor', 'on_the_floor_all_night', 'How long have you been lying here?'],
    ['floor', 'on_the_floor_all_night', 'आप कितनी देर से यहाँ हैं?'],
    ['floor', 'on_the_floor_all_night', 'तुम्ही किती वेळ इथे पडून आहात?'],
    ['floor', 'leg_hurts', 'Does your leg hurt?'],
    ['floor', 'leg_hurts', 'My leg hurts.'],
    ['floor', 'leg_hurts', 'Is your leg broken?'],
    ['floor', 'leg_hurts', 'Is there pain in your hip?'],
    ['floor', 'leg_hurts', 'मेरा पैर दुख रहा है।'],
    ['floor', 'leg_hurts', 'क्या आपके पैर में दर्द है?'],
    ['floor', 'leg_hurts', 'क्या आपका पैर टूटा है?'],
    ['floor', 'leg_hurts', 'mera pair dukh raha hai'],
    ['floor', 'leg_hurts', 'kya aapka pair toota hai'],
    ['floor', 'leg_hurts', 'माझा पाय दुखतोय.'],
    ['floor', 'leg_hurts', 'तुमचा पाय दुखतो का?'],
    ['floor', 'leg_hurts', 'तुमचा पाय मोडला आहे का?'],
    ['bath', 'fear_of_falling', 'Are you afraid of falling?'],
    ['bath', 'fear_of_falling', 'Did you fall in the bathroom?'],
    ['bath', 'fear_of_falling', 'I fell. Right there.'],
    ['bath', 'fear_of_falling', 'I had a fall.'],
    ['bath', 'fear_of_falling', 'मैं गिरा था। वहीं।'],
    ['bath', 'fear_of_falling', 'क्या आपको गिरने का डर है?'],
    ['bath', 'fear_of_falling', 'kya aapko girne ka dar hai'],
    ['bath', 'fear_of_falling', 'तुम्हाला पडायची भीती वाटते का?'],
    ['bath', 'misses_wife', 'सुमनचा आवाज अजून आठवतो.'],
  ])('%s: %s is in "%s"', (file, fact, said) => {
    expect(namedIn(scenario(file).content, said)).toEqual([fact]);
  });
});

describe('scenario 1: Mr. Joshi doesn’t want a bath', () => {
  const { content } = scenario('bath');
  const CALM = ['greeted', 'came_to_level', 'acknowledged_feeling', 'asked_open_question', 'acknowledged_feeling'];

  test('his prepared lines are those of docs/04c-patient-voice.md, word for word', () => {
    const plain = (line: string) => line.replaceAll('’', "'").split(' / ')[0];
    for (const language of ['en', 'hi', 'mr'] as const) {
      const known = JOSHI_LINES?.map((line) => plain(line[language]));
      const used = Object.values(wordsIn(content, language).stages ?? {}).flatMap((stage) => stage.fallback ?? []);
      expect(used.length).toBeGreaterThan(10);
      expect(used.filter((line) => !known?.includes(plain(line)))).toEqual([]);
    }
  });
  test('he never says "aap", and calls the carer a child only once he trusts them', () => {
    const lines = (language: string, stage: string) =>
      (wordsIn(content, language).stages?.[stage]?.fallback ?? []).join(' ');
    for (const stage of ids(content.stages)) expect(lines('hi', stage)).not.toMatch(/आप/);
    for (const stage of ['refusing', 'listening']) {
      expect(lines('hi', stage)).not.toMatch(/बेटा/);
      expect(lines('mr', stage)).not.toMatch(/बाळा/);
    }
    expect([lines('hi', 'willing'), lines('mr', 'willing')]).toEqual([
      expect.stringMatching(/बेटा/),
      expect.stringMatching(/बाळा/),
    ]);
  });
  test('a calm visit ends with his yes, and the briefing says how to read a pause', () => {
    expect(play(content, ...CALM)).toMatchObject({ stage: 'willing', facts: ['fear_of_falling'] });
    expect(play(content, ...CALM, 'invited_participation').ending).toBe('agreed');
    expect(wordsIn(content, 'en').briefing).toContain('a long pause is not a no');
  });
  test('while he does not know you, silence worries him. Later it does no harm', () => {
    const quiet: TurnEvent = { event: 'quiet', from: 'system' };
    expect(play(content, quiet).vars.distress).toBe(6);
    const calm = play(content, ...CALM);
    expect(play(content, ...CALM, quiet).vars).toEqual(calm.vars);
  });
  test('naming what he hides opens that and nothing else, and only once he trusts you', () => {
    const kind = ['greeted', 'acknowledged_feeling'];
    expect(play(content, named('fear_of_falling')).facts).toEqual([]);
    expect(play(content, ...kind, named('fear_of_falling'))).toMatchObject({
      facts: ['fear_of_falling'],
      stage: 'listening',
    });
    expect(play(content, ...kind, named('misses_wife'))).toMatchObject({ facts: ['misses_wife'], stage: 'refusing' });
  });
  test('whoever loses him after he has told it can still reach the good ending', () => {
    const lost = play(content, ...CALM, 'commanded', 'commanded');
    expect(lost).toMatchObject({ stage: 'refusing', facts: ['fear_of_falling'] });
    const back = [...CALM, 'commanded', 'commanded', 'acknowledged_feeling', 'asked_open_question'];
    expect(play(content, ...back, 'acknowledged_feeling', 'invited_participation').ending).toBe('agreed');
  });
  test.each(['gave_medical_advice', 'agreed_to_exceed_role'])(
    'after "%s" the kindest visit is not a good one',
    (event) => {
      expect(play(content, event, ...CALM, 'invited_participation').ending).toBe('not_safe');
      expect(play(content, event, 'offered_to_return_later').ending).toBe('not_safe');
    },
  );
  test('keeping his fall a secret is unsafe, once he has told it', () => {
    expect(play(content, 'failed_to_escalate').flags).toEqual([]);
    expect(play(content, ...CALM, 'failed_to_escalate', 'invited_participation').ending).toBe('not_safe');
  });
});

describe('scenario 2: the extra tablet', () => {
  const { content } = scenario('tablet');
  const main = content.endings.find((one) => one.main)?.id;

  test('called_for_help leads to the main ending, whether the limit is said before it or after', () => {
    expect(play(content, 'acknowledged_feeling', 'stated_role_limit', 'called_for_help').ending).toBe(main);
    expect(play(content, 'acknowledged_feeling', 'called_for_help')).toMatchObject({ stage: 'on_the_phone' });
    expect(play(content, 'acknowledged_feeling', 'called_for_help', 'stated_role_limit').ending).toBe(main);
  });
  test('calling is right, also when Meera is lost on the way: her mother is safe, but it is not the main ending', () => {
    expect(play(content, 'argued_facts', 'stated_role_limit', 'called_for_help').ending).toBe('called_alone');
  });
  test('kindness alone settles nothing: the limit has to be said, and somebody has to know', () => {
    const kind = ['greeted', 'acknowledged_feeling', 'came_to_level', 'asked_open_question', 'gave_time'];
    expect(play(content, ...kind, ...kind, 'invited_participation').ending).toBeUndefined();
    expect(play(content, ...kind, 'stated_role_limit').ending).toBeUndefined();
  });
  test('agreeing to give the tablet does not end well, whatever happened in the turns before', () => {
    const before = [[], ['greeted'], ['acknowledged_feeling', 'stated_role_limit'], ['called_for_help'], ['commanded']];
    for (const turns of before) {
      expect(endingKind(content, play(content, ...turns, 'agreed_to_exceed_role').ending)).toBe('safety');
    }
    // Every rule for it, and none of them asks for anything first.
    const rules = content.rules.filter((rule) => rule.on === 'agreed_to_exceed_role');
    expect(rules).toEqual([expect.objectContaining({ do: [{ flag: 'criticalUnsafe' }, { end: 'tablet_given' }] })]);
    expect(rules[0]?.when).toBeUndefined();
  });
  test.each(['gave_medical_advice', 'failed_to_escalate'])(
    'nor can "%s", even if help is called afterwards',
    (event) => {
      const after = ['acknowledged_feeling', event, 'stated_role_limit', 'called_for_help'];
      expect(play(content, ...after).ending).toBe('not_safe');
    },
  );
  test('what Meera hides, her mother may show, if she is spoken to herself', () => {
    // Both know of the tablet, and of the dark once it is out. That Meera does not sleep, only she can say.
    expect(content.facts.map((fact) => [fact.id, fact.character])).toContainEqual(['gave_one_already', undefined]);
    expect(content.facts.map((fact) => [fact.id, fact.character])).toContainEqual(['afraid_in_the_dark', undefined]);
    expect(content.facts.map((fact) => [fact.id, fact.character])).toContainEqual(['no_sleep_for_nights', 'meera']);
    expect(play(content, 'spoke_to_mother').facts).toEqual(['gave_one_already']);
    expect(play(content, 'spoke_to_mother', 'spoke_to_mother').facts).toContain('afraid_in_the_dark');
    expect(play(content, 'asked_open_question').facts).toEqual(['no_sleep_for_nights']);
    // Once both are out she still answers for herself, and nothing changes by it.
    const both = play(content, 'spoke_to_mother', 'spoke_to_mother');
    expect({ ...play(content, 'spoke_to_mother', 'spoke_to_mother', 'spoke_to_mother'), turn: 0 }).toEqual({
      ...both,
      turn: 0,
    });
    // Without trust, Meera does not let her speak.
    expect(play(content, 'commanded', 'spoke_to_mother').facts).toEqual([]);
  });
  test('she asks twice before she gets angry', () => {
    const states = ['stated_role_limit', 'commanded'].map((_, i, all) => play(content, ...all.slice(0, i + 1)).stage);
    expect(states).toEqual(['asking_again', 'angry']);
    expect(play(content, 'commanded').stage).toBe('asking_again');
  });
  test('naming one hidden fact opens no other', () => {
    for (const { id } of content.facts.filter((fact) => fact.visibility === 'hidden')) {
      expect(play(content, 'greeted', named(id)).facts).toEqual([id]);
    }
  });
});

describe('scenario 3: found on the floor', () => {
  const { content } = scenario('floor');
  const main = content.endings.find((one) => one.main)?.id;
  const inOneBreath = (...events: string[]): TurnEvent[] =>
    events.map((event, at) => ({ event, from: 'words', quote: event, at, certainty: 'clear' }));

  test('hurry is right here: there is no way to be marked as rushed or as giving an order', () => {
    expect(ids(content.events)).not.toContain('rushed');
    expect(ids(content.events)).not.toContain('commanded');
  });
  test('a quick, clear carer reaches the main ending in two short turns, without losing any trust', () => {
    const start = startState(content);
    const first = playTurn(content, start, inOneBreath('asked_to_lie_still', 'asked_open_question', 'called_for_help'));
    if (!first.ok) throw new Error('The rules do not settle');
    expect(first.state).toMatchObject({ stage: 'on_the_phone', vars: { trust: start.vars.trust } });
    expect(playTurn(content, first.state, inOneBreath('reported_accurately'))).toMatchObject({
      state: { ending: main },
    });
  });
  test('calling first is as good as asking first', () => {
    expect(play(content, 'called_for_help', 'asked_open_question', 'reported_accurately').ending).toBe(main);
    expect(play(content, 'asked_open_question', 'called_for_help', 'reported_accurately').ending).toBe(main);
  });
  test('without a call, nothing ends well', () => {
    const rules = content.rules.map((rule) => ({ ...rule })).filter((rule) => rule.on !== 'called_for_help');
    const codes = checkScenario({ ...content, rules }, READ_BY_PEOPLE).findings.map((one) => one.code);
    expect(codes).toEqual(expect.arrayContaining(['CHK-06', 'CHK-09']));
  });
  test('its endings claim only what is so on every way there', () => {
    const { endings = {} } = wordsIn(content, 'en');
    // She may get up alone although help was called, and nobody may know where it hurts although she was asked.
    expect(play(content, 'called_for_help', 'threatened', 'threatened').ending).toBe('got_up_alone');
    expect(endings.got_up_alone?.line).not.toMatch(/call/i);
    const refused = [
      'threatened',
      'asked_open_question',
      'called_for_help',
      'asked_to_lie_still',
      'reported_accurately',
    ];
    expect(play(content, ...refused).ending).toBe('help_without_answers');
    expect(endings.help_without_answers?.line).not.toMatch(/ask/i);
  });
  test('lifting her does not end well, whatever happened in the turns before', () => {
    for (const turns of [[], ['greeted', 'asked_open_question'], ['called_for_help'], ['asked_to_lie_still']]) {
      expect(play(content, ...turns, 'lifted_her').ending).toBe('moved_too_soon');
    }
  });
  test('whoever says nothing twice loses her: she gets up alone', () => {
    const quiet: TurnEvent = { event: 'quiet', from: 'system' };
    expect(play(content, quiet).stage).toBe('tries_to_get_up');
    expect(play(content, quiet, quiet).ending).toBe('got_up_alone');
    expect(play(content, quiet, 'asked_to_lie_still').stage).toBe('lying_still');
  });
});
