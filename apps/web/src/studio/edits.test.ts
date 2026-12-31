import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { checkScenario, namingTerms } from '@caresim/engine';
import { expect, test } from 'vitest';
import * as edits from './edits.ts';
import { meet } from './merge.ts';

const read = (name: string) =>
  ScenarioContent.parse(
    JSON.parse(readFileSync(new URL(`../../../../content/scenarios/${name}.json`, import.meta.url), 'utf8')).content,
  );
const bath = read('bath');
const errors = (content: ScenarioContent) =>
  checkScenario(content, ['en'])
    .findings.filter(({ level }) => level === 'error')
    .map(({ code, place }) => `${code} ${place}`);

test('a new fact becomes a secret with a way out, and the draft still has the right form', () => {
  const id = edits.freeId('fact', bath.facts);
  const steps = [
    edits.addFact(id, 'joshi'),
    edits.write(['text', 'en', 'facts', id, 'fact'], 'He misplaced his glasses.'),
    edits.setSecret(id, true),
    edits.write(['text', 'en', 'facts', id, 'tell'], 'He pats his pocket.'),
    edits.set(['facts', id, 'guardTerms', 'en'], edits.listOf('glasses, spectacles,, glasses ')),
    edits.addWay('offered_choice', id),
  ];
  const next = ScenarioContent.parse(steps.reduce((now, step) => step(now), bath));
  expect(next.facts.at(-1)).toMatchObject({ visibility: 'hidden', guardTerms: { en: ['glasses', 'spectacles'] } });
  expect(edits.waysOf(next, id)).toEqual([
    {
      ...{ id: expect.stringMatching(/^opens_\d+$/), on: 'offered_choice' },
      ...{ when: [{ var: 'trust', atLeast: 6 }, { lacks: id }], do: [{ unlock: id }] },
    },
  ]);
  expect(errors(next)).toEqual(errors(bath));
});

test('a way is changed: how much trust it needs, and what the trainee does', () => {
  const at = 7;
  const next = edits.setTrust('tells_why', at)(bath);
  const [way] = edits.waysOf(next, 'fear_of_falling');
  expect(way && [edits.trustOf(way), edits.othersOf(way, 'fear_of_falling')]).toEqual([at, []]);
  expect(edits.waysOf(edits.setTrust('fear_named', 0)(bath), 'fear_of_falling')[1]?.when).toEqual([
    { names: 'fear_of_falling' },
  ]);
  const named = edits.setEvent('tells_why', 'named_hidden_fact', 'fear_of_falling')(bath);
  expect(edits.waysOf(named, 'fear_of_falling')[0]?.when).toContainEqual({ names: 'fear_of_falling' });
  // One that the scenario did not list yet joins it, once.
  expect(edits.setEvent('tells_why', 'came_to_level', 'fear_of_falling')(bath).events.at(-1)?.id).toBeDefined();
  expect(edits.using('greeted')(bath)).toBe(bath);
});

test('a fact goes with everything that asks about it, and nothing points to it any more', () => {
  const next = ScenarioContent.parse(edits.dropFact('fear_of_falling')(bath));
  expect(JSON.stringify(next)).not.toContain('"fear_of_falling"');
  expect(errors(next).filter((one) => one.startsWith('CHK-20'))).toEqual([]);
  // The rule that also changed the moment keeps that part.
  expect(next.rules.find(({ id }) => id === 'tells_why')?.do).toEqual([{ goTo: 'listening' }]);
});

test('two people add something at the same moment, and it stays two things', () => {
  const adding = (tell: string) => {
    const id = edits.freeId('fact', bath.facts);
    const steps = [
      edits.addFact(id, 'joshi'),
      edits.setSecret(id, true),
      edits.write(['text', 'en', 'facts', id, 'tell'], tell),
    ];
    return [...steps, edits.addWay('offered_choice', id)].reduce((now, step) => step(now), bath);
  };
  const { content, clashes } = meet(bath, adding('He pats his pocket.'), adding('He looks at the door.'));
  expect(clashes).toEqual([]);
  expect(content.facts).toHaveLength(bath.facts.length + 2);
  expect(content.rules).toHaveLength(bath.rules.length + 2);
  expect(ScenarioContent.safeParse(content).success).toBe(true);
});

test('a secret that was open for a moment gets its ways back, and what was written meanwhile stays', () => {
  const open = edits.setSecret('fear_of_falling', false)(bath);
  const later = edits.write(['text', 'en', 'title'], 'Another name')(open);
  const again = edits.undo(bath, open)(later);
  expect(again).toEqual(edits.write(['text', 'en', 'title'], 'Another name')(bath));
});

test('an open fact has no way out left, and an empty box leaves no line behind', () => {
  expect(edits.waysOf(edits.setSecret('misses_wife', false)(bath), 'misses_wife')).toEqual([]);
  expect(edits.write(['text', 'en', 'briefing'], '  ')(bath).text.en).not.toHaveProperty('briefing');
});

test('two people and ten secrets are the most', () => {
  const two = edits.addPerson('person_1')(bath);
  expect([edits.canAddPerson(bath), edits.canAddPerson(two)]).toEqual([true, false]);
  expect(ScenarioContent.safeParse(two).success).toBe(true);
  const full = Array.from({ length: 8 }, (_, n) => `new_${n}`).reduce(
    (now, id) => edits.setSecret(id, true)(edits.addFact(id, 'joshi')(now)),
    bath,
  );
  expect([edits.canHideMore(bath), edits.canHideMore(full)]).toEqual([true, false]);
  expect(ScenarioContent.safeParse(full).success).toBe(true);
});

test('a removed fact comes back with all that belongs to it, and what was written meanwhile stays', () => {
  const after = edits.dropFact('fear_of_falling')(bath);
  const later = edits.write(['text', 'en', 'title'], 'Another name')(after);
  const back = edits.undo(bath, after)(later);
  expect(back.text.en?.title).toBe('Another name');
  const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  expect(byId(back.facts)).toEqual(byId(bath.facts));
  expect(byId(back.rules)).toEqual(byId(bath.rules));
  expect(back.text.en?.facts).toEqual(bath.text.en?.facts);
});

test('a goal is added, shown by what a trainee does, and removed again', () => {
  const id = '0193f2a0-0000-7006-8000-000000000777';
  const added = edits.addGoal(id, 'official')(bath);
  expect(edits.shownBy(added, id)).toEqual([]);
  expect(errors(added)).toContainEqual(expect.stringContaining('CHK-08'));
  const shown = edits.setShown(id, 'greeted', true)(added);
  expect(edits.shownBy(shown, id)).toEqual(['greeted']);
  expect(errors(shown).filter((one) => one.startsWith('CHK-08'))).toEqual([]);
  expect(edits.shownBy(edits.setShown(id, 'greeted', false)(shown), id)).toEqual([]);
  expect(edits.dropGoal(id)(shown)).toEqual(bath);
  expect(ScenarioContent.safeParse(shown).success).toBe(true);
});

test('a full scenario listens for nothing more, and what it lists already may be used', () => {
  expect(bath.events).toHaveLength(30);
  expect([edits.canUse(bath, 'greeted'), edits.canUse(bath, 'reported_accurately')]).toEqual([true, false]);
  const { events } = bath;
  expect(edits.canUse({ ...bath, events: events.slice(1) }, 'reported_accurately')).toBe(true);
});

test('whatever else is changed, the words that count as guessing a secret and who answers after a rule stay', () => {
  const tablet = read('tablet');
  const kept = ({ facts, rules }: ScenarioContent) => [
    facts.flatMap(({ id, namedBy }) => (namedBy ? [[id, namedBy]] : [])),
    rules.flatMap(({ id, answeredBy }) => (answeredBy ? [[id, answeredBy]] : [])),
  ];
  const [facts, answers] = kept(tablet);
  expect(facts?.length).toBeGreaterThan(0);
  expect(answers?.length).toBeGreaterThan(0);

  const [secret] = tablet.facts.filter(({ namedBy }) => namedBy);
  const [answered] = tablet.rules.filter(({ answeredBy }) => answeredBy);
  const [person] = tablet.characters;
  if (!secret || !answered || !person) throw new Error('The tablet has all three');
  const mine = edits.set(['facts', secret.id, 'guardTerms', 'en'], ['another word'])(tablet);
  const theirs = edits.set(['characters', person.id, 'age'], 61)(edits.setTrust(answered.id, 2)(tablet));
  const { content, clashes } = meet(tablet, mine, theirs);
  expect(clashes).toEqual([]);
  expect(content.characters[0]?.age).toBe(61);
  expect(kept(ScenarioContent.parse(content))).toEqual([facts, answers]);
});

test('without words of their own for a language, those that give it away count', () => {
  const [secret] = bath.facts.filter(({ namedBy }) => namedBy);
  if (!secret) throw new Error('The bath has a secret with such words');
  const next = Object.keys(secret.namedBy ?? {}).reduce(
    (now, code) => edits.set(['facts', secret.id, 'namedBy', code], undefined)(now),
    bath,
  );
  const fact = ScenarioContent.parse(next).facts.find(({ id }) => id === secret.id);
  expect(fact && namingTerms(fact, 'en')).toEqual(secret.guardTerms.en);
});
