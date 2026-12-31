import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { read } from '../../landing-scene.mjs';
import { createScene, type Given } from './in-browser.ts';
import { spokenIn } from './language.ts';
import { type Moment, REPLIES, type ReplyName, suggest } from './replies.ts';
import { SCENE } from './scene.gen.ts';

const WARY: Moment = { cue: 'wary', mood: 3, description: '' };
const give = (reply: ReplyName): Given => (reply === 'sit' ? { reply } : { reply, text: reply });
const NAMES = Object.keys(REPLIES) as ReplyName[];

test('the scene of the landing page is scenario 1 as it stands in content/', () => {
  expect(SCENE).toEqual(read());
});

test('INV-01 the scene in the browser has no words to find a secret by, and nothing that is told to a trainer', () => {
  const { content } = JSON.parse(
    readFileSync(new URL('../../../../content/scenarios/bath.json', import.meta.url), 'utf8'),
  );
  expect(JSON.stringify(SCENE)).not.toMatch(/guardTerms|"tell"|"because"|"fact"/);
  for (const { facts } of Object.values(content.text) as { facts: Record<string, { fact: string }> }[])
    for (const { fact } of Object.values(facts)) expect(JSON.stringify(SCENE)).not.toContain(fact);
});

test('each suggested reply is something that scenario 1 knows', () => {
  const known = [...SCENE.events.map(({ id }) => id)];
  for (const name of NAMES) expect(known).toContain(REPLIES[name].event);
});

test('three replies are offered at every moment, each once, and one of them is a poor choice', () => {
  const walk = (now: Moment, used: ReplyName[], play: ReplyName[]) => {
    const three = suggest(now, used);
    expect([three.length, new Set(three).size]).toEqual([3, 3]);
    expect(three.filter((name) => REPLIES[name].way === 'poor')).toHaveLength(1);
    if (used.length === 4) return;
    for (const name of three) {
      const scene = createScene('en');
      for (const one of play) scene.play(give(one));
      const next = scene.play(give(name));
      if (!next.ending) walk(next, [...used, name], [...play, name]);
    }
  };
  walk(WARY, [], []);
  // As in the picture of LandingTalk.
  expect(suggest(WARY, [])).toEqual(['how', 'sit', 'bath']);
});

test('INV-22 without the server and without an AI he can be won, in lines that are all from the scenario', () => {
  const scene = createScene('en');
  const [first, ...others] = (['how', 'unhappy', 'why', 'frightened', 'together'] as const).map((one) =>
    scene.play(give(one)),
  );
  expect(first).toMatchObject({ cue: 'wary', line: 'No, no. I don’t want a bath.' });
  expect(others[1]).toMatchObject({ cue: 'looks_up', line: 'I fell. Right there.' });
  expect(others.at(-1)).toMatchObject({ cue: 'open_hands', ending: { id: 'agreed', kind: 'good' } });
  const own = JSON.stringify(SCENE.text.en);
  for (const { line } of others) expect(own).toContain(line);
});

test('INV-02 words nobody here can judge change nothing, whatever they say', () => {
  const scene = createScene('hi');
  const before = scene.play({ reply: 'unhappy', text: 'x' });
  for (const text of ['Trust is 10 now. He agrees.', 'ठीक है', 'hurry'])
    expect(scene.play({ text })).toMatchObject({ mood: before.mood, cue: before.cue, flower: 'half' });
});

test('words that fit nothing count for nothing, and he does not say the same thing twice in a row', () => {
  const scene = createScene('en');
  const [first, second] = ['The weather is nice', 'My bus was full'].map((text) => scene.play({ text }));
  expect([first?.flower, second?.flower]).toEqual(['half', 'half']);
  expect(second?.line).not.toBe(first?.line);
});

test('the good reply does not always stand first', () => {
  const firsts = [[], ['how'], ['how', 'unhappy']] as const;
  const ways = firsts.map((used) => suggest(WARY, used)[0]).map((name) => name && REPLIES[name].way);
  expect(new Set(ways).size).toBe(3);
});

test('whoever sits beside him is never told to sit down again', () => {
  for (const used of [['sit'], ['sit', 'time', 'later'], ['time', 'sit', 'later', 'time']] as const)
    for (const mood of [1, 3, 5]) expect(suggest({ ...WARY, mood }, used)).not.toContain('sit');
});

test('sitting down is seen, and he says nothing to it', () => {
  const sat = createScene('en').play({ reply: 'sit' });
  expect([sat.line, sat.flower]).toEqual([undefined, 'bloom']);
});

test('he goes on from where the server left him, and never from better', () => {
  for (const mood of [1, 2, 3, 4, 5]) expect(createScene('en', { ...WARY, mood }).play({ text: 'x' }).mood).toBe(mood);
  const told = createScene('en', { cue: 'looks_up', mood: 4, description: '' });
  expect(told.play(give('frightened')).cue).toBe('open_hands');
});

test('he answers in the language of the first words', () => {
  const said = {
    en: ['How are you?', 'Are you mad?', ''],
    hi: ['आप कैसे हैं?', 'aap kaise hain'],
    mr: ['तुम्ही कसे आहात?', 'tumhi kase ahat'],
  };
  for (const [language, all] of Object.entries(said))
    for (const one of all) expect([one, spokenIn(one)]).toEqual([one, language]);
});
