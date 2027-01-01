import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { CHECKS, checkScenario } from '@caresim/engine';
import { loadMessages } from '@caresim/lang';
import { expect, test } from 'vitest';
import { type Edit, set } from './edits.ts';
import { type Explained, explain, gapsIn, worthShowing } from './findings.ts';
import { replay, stopsOf } from './watch.ts';

const bath = ScenarioContent.parse(
  JSON.parse(readFileSync(new URL('../../../../content/scenarios/bath.json', import.meta.url), 'utf8')).content,
);
const named = {
  event: (id: string) => `[${id}]`,
  line: ({ path }: { path: readonly (string | number)[] }) => path.join('.'),
  language: (code: string) => code,
  persona: (id: string) => `what ${id} is like`,
  list: (all: readonly string[]) => all.join(' and '),
};
/** Everything that is said about the bath after these changes. */
function sayAfter(...edits: Edit[]): (Explained & { path?: readonly string[] | undefined })[] {
  const content = ScenarioContent.parse(edits.reduce((now, edit) => edit(now), bath));
  const { findings } = checkScenario(content, ['en']);
  return worthShowing(content, findings, true).map((one) => ({ ...explain(content, one, named), path: one.path }));
}
const one = (all: ReturnType<typeof sayAfter>, says: string) => all.filter((it) => it.says === says);

test('the first scenario has nothing to mend', () => {
  expect(sayAfter()).toEqual([]);
  expect(gapsIn(bath)).toEqual([]);
});

test('every code of the checker has its sentence in the pack', async () => {
  const en = await loadMessages('en');
  for (const code of Object.keys(CHECKS)) {
    const place = code === 'CHK-15' ? 'text.mr' : 'text.en.title';
    const { says } = explain(bath, { code, level: 'error', place, message: '', languages: ['en'] }, named);
    expect(Object.keys(en.studio.found), code).toContain(says);
  }
});

test('five planted mistakes each lead to the field that mends them', () => {
  const [goal] = bath.criteria;
  const secret = bath.facts.find(({ visibility }) => visibility === 'hidden');
  const [stage] = bath.stages;
  if (!goal || !secret || !stage) throw new Error('The bath has a goal, a secret and a moment');
  const [term] = secret.guardTerms.en ?? [];
  const all = sayAfter(
    set(['rubric', goal.id, 'shownBy'], []),
    set(['facts', secret.id, 'guardTerms', 'en'], []),
    set(['text', 'en', 'stages', stage.id, 'fallback'], undefined),
    set(['text', 'mr', 'briefing'], undefined),
    set(['facts', secret.id, 'guardTerms', 'hi'], ['zzz']),
    (now) => ({ ...now, rules: now.rules.filter((rule) => !rule.do.some((effect) => 'unlock' in effect)) }),
  );
  expect(one(all, 'noProof')[0]?.fix).toEqual({ page: 'goals', at: `criteria.${goal.id}` });
  expect(one(all, 'noGuard')[0]?.fix).toEqual({ page: 'people', at: `facts.${secret.id}.guardTerms.en` });
  expect(one(all, 'noLine')[0]?.fix).toEqual({ page: 'words', at: `text.en.stages.${stage.id}.fallback` });
  expect(one(all, 'neverOpens')[0]?.fix).toEqual({ page: 'people', at: `facts.${secret.id}.opens` });
  expect(one(all, 'missingLines')).toMatchObject([
    { values: { language: 'mr', count: 1 }, fix: { page: 'words', at: 'text.mr.briefing' } },
  ]);

  const early = sayAfter(set(['text', 'en', 'briefing'], `Think of the ${term}.`));
  expect(one(early, 'tooEarly')[0]?.fix).toEqual({ page: 'words', at: 'text.en.briefing' });
});

test('a kind word again and again: the steps play, and the last place is the ending they win', () => {
  const [good] = bath.endings.filter(({ kind }) => kind === 'good');
  if (!good) throw new Error('The bath can end well');
  const wins: Edit = (now) => ({
    ...now,
    rules: [
      ...now.rules,
      { id: 'count_up', on: 'offered_to_return_later', do: [{ add: 'trust', by: 2 }] },
      { id: 'win', on: 'auto', when: [{ var: 'trust', atLeast: 7 }], do: [{ end: good.id }] },
    ],
  });
  const [found] = one(sayAfter(wins), 'repeatWins');
  expect(found?.values).toMatchObject({ name: bath.text.en?.endings?.[good.id]?.name, count: found?.path?.length });
  const moments = replay(wins(bath), found?.path ?? []);
  expect(moments).toHaveLength((found?.path?.length ?? 0) + 1);
  expect(stopsOf(moments ?? []).at(-1)).toMatchObject({ id: good.id, isEnding: true });
});

test('INV-01: with two secrets nobody guesses which one was named, so nothing is played', () => {
  const [secret] = bath.facts.filter(({ visibility }) => visibility === 'hidden');
  if (!secret) throw new Error('The bath has a secret');
  const withFacts = (...facts: typeof bath.facts) => ({ ...bath, facts, rules: [] });
  expect(replay(withFacts(secret, { ...secret, id: 'another' }), ['named_hidden_fact'])).toBeUndefined();
  expect(replay(withFacts(secret), ['named_hidden_fact'])).toHaveLength(2);
});

test('a secret that is heard too early in three languages is one thing to mend', () => {
  const [secret] = bath.facts.filter(({ visibility }) => visibility === 'hidden');
  const content = ['en', 'hi', 'mr'].reduce(
    (now, code) => set(['text', code, 'briefing'], `… ${secret?.guardTerms[code]?.[0]} …`)(now),
    bath,
  );
  const faults = worthShowing(content, checkScenario(content, ['en']).findings, true);
  expect(faults.map((it) => explain(content, it, named))).toEqual([
    {
      ...{ says: 'tooEarly', values: { name: 'briefing', language: 'en and hi and mr' } },
      fix: { page: 'words', at: 'text.en.briefing' },
    },
  ]);
});

test('once a scenario is written, a language that nobody approved is news', () => {
  const { findings } = checkScenario(bath, ['en', 'hi']);
  expect(worthShowing(bath, findings, true)).toEqual([]);
  expect(worthShowing(bath, findings, false).map((it) => explain(bath, it, named))).toEqual([
    { says: 'notApproved', values: { language: 'mr' } },
  ]);
});

test('an empty draft says what is still needed', () => {
  const empty = {
    ...bath,
    meta: { topics: [], safetyCritical: false },
    criteria: [],
    characters: [],
    endings: [],
    stages: [],
  };
  expect(gapsIn(empty).map(({ says }) => says)).toEqual(['noGoal', 'nobody', 'fewEndings', 'noRoom']);
});
