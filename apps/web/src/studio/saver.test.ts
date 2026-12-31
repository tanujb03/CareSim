import type { ScenarioContent, Version } from '@caresim/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { ASK_AGAIN } from '../api/data.ts';
import { put } from './merge.ts';
import { createSaver, PAUSE } from './saver.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const empty: ScenarioContent = {
  meta: { topics: [], safetyCritical: false },
  vars: [{ id: 'trust', start: 5 }],
  ...{ criteria: [], characters: [], facts: [], stages: [], events: [], rules: [], endings: [] },
  ...{ rubric: [], perception: [], hints: [] },
  text: { en: { title: 'The bath' } },
};
const TITLE = ['text', 'en', 'title'];
const BRIEFING = ['text', 'en', 'briefing'];
const failed = (code: CallFailed['code'], details = {}) => new CallFailed(code, 'x', details);

/** The API with one draft in it. */
function server() {
  const api = {
    ...{ rev: 3, content: empty, sent: 0, fails: [] as CallFailed[], took: 0, loses: false },
    another(path: string[], value: unknown) {
      api.content = put(api.content, path, value);
      api.rev += 1;
    },
  };
  const version = () => ({ rev: api.rev, content: api.content }) as Version;
  const saver = createSaver(version(), {
    async send(rev, content) {
      api.sent += 1;
      if (api.took) await new Promise((done) => setTimeout(done, api.took));
      const fail = api.fails.shift();
      if (fail) throw fail;
      if (rev !== api.rev)
        throw failed('EDIT_CONFLICT', { rev: api.rev, by: { id: 'r', name: 'Ravi' }, at: '2026-12-27T10:00:00.000Z' });
      api.content = content;
      api.rev += 1;
      if (api.loses) {
        api.loses = false;
        throw failed('UNREACHABLE');
      }
      return version();
    },
    load: async () => version(),
    onSaved: () => {},
  });
  const type = (path: string[], value: unknown) => saver.change((content) => put(content, path, value));
  return { api, saver, type };
}

test('whoever goes on typing loses at most a second: the wait counts from the first letter', async () => {
  const { api, type } = server();
  for (const letters of ['T', 'Th', 'The', 'The ', 'The t', 'The ta']) {
    type(BRIEFING, letters);
    await vi.advanceTimersByTimeAsync(PAUSE / 5);
  }
  expect(api.sent).toBe(1);
  expect(api.content.text.en?.briefing).toBe('The t');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(api.content.text.en?.briefing).toBe('The ta');
});

test('what is typed while a save is on its way is saved next, and only then it says "saved"', async () => {
  const { api, saver, type } = server();
  api.took = 500;
  type(TITLE, 'A');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saving');
  type(TITLE, 'AB');
  await vi.advanceTimersByTimeAsync(500);
  expect(saver.now().at).toBe('waiting');
  await vi.advanceTimersByTimeAsync(PAUSE + 500);
  expect(saver.now()).toMatchObject({ at: 'saved', savedAt: new Date() });
  expect(api.content.text.en?.title).toBe('AB');
});

test('without a connection it says so, keeps everything, and tries again by itself', async () => {
  const { api, saver, type } = server();
  api.fails = [failed('UNREACHABLE')];
  type(TITLE, 'A');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now()).toMatchObject({ at: 'failed', content: { text: { en: { title: 'A' } } } });
  await vi.advanceTimersByTimeAsync(ASK_AGAIN);
  expect(saver.now().at).toBe('saved');
  expect(saver.now().error).toBeUndefined();
  expect(api.content.text.en?.title).toBe('A');
});

test('what the API refuses is not sent again and again, only after the next change', async () => {
  const { api, saver, type } = server();
  api.fails = [failed('INVALID_STATE')];
  type(TITLE, 'A');
  await vi.advanceTimersByTimeAsync(10 * ASK_AGAIN);
  expect([api.sent, saver.now().at]).toEqual([1, 'failed']);
  type(TITLE, 'AB');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
});

test('somebody else saved something different: both are kept, and nobody is asked', async () => {
  const { api, saver, type } = server();
  api.another(BRIEFING, 'Theirs');
  type(TITLE, 'Mine');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
  expect(api.content.text.en).toEqual({ title: 'Mine', briefing: 'Theirs' });
});

test.each([
  ['theirs', 'Theirs'],
  ['yours', 'Mine'],
] as const)('somebody else changed the same: nothing is saved until a choice, and "%s" wins', async (which, title) => {
  const { api, saver, type } = server();
  api.another(TITLE, 'Theirs');
  type(TITLE, 'Mine');
  await vi.advanceTimersByTimeAsync(PAUSE);
  const { at, clash } = saver.now();
  expect(at).toBe('clash');
  expect(clash).toEqual({
    ...{ by: 'Ravi', at: '2026-12-27T10:00:00.000Z' },
    about: [{ path: TITLE, theirs: 'Theirs', yours: 'Mine' }],
  });
  // Something else can still be written meanwhile, and waits too.
  type(BRIEFING, 'More');
  await vi.advanceTimersByTimeAsync(5 * PAUSE);
  expect(api.content.text.en).toEqual({ title: 'Theirs' });
  const [first] = clash?.about ?? [];
  if (first) saver.choose(first, which);
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
  expect(api.content.text.en).toEqual({ title, briefing: 'More' });
});

test('before something else happens with the draft, everything is saved at once', async () => {
  const { api, saver, type } = server();
  type(TITLE, 'A');
  expect(await saver.settle()).toBe(true);
  expect(api.content.text.en?.title).toBe('A');
  api.fails = [failed('UNREACHABLE'), failed('UNREACHABLE')];
  type(TITLE, 'AB');
  expect(await saver.settle()).toBe(false);
});

test('what is typed during that saving is saved too, before it says that everything is', async () => {
  const { api, saver, type } = server();
  api.took = 500;
  type(TITLE, 'A');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saving');
  type(TITLE, 'AB');
  const settled = saver.settle();
  await vi.advanceTimersByTimeAsync(2 * api.took);
  expect(await settled).toBe(true);
  expect(api.content.text.en?.title).toBe('AB');
});

/** Both changed the title, and nothing is chosen yet. */
async function clashing(path: string[] = TITLE, [theirs, mine]: readonly [unknown, unknown] = ['Theirs', 'Mine']) {
  const all = server();
  all.api.another(path, theirs);
  all.type(path, mine);
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(all.saver.now().at).toBe('clash');
  return all;
}

test('with two clashes nothing is saved until both are chosen', async () => {
  const { api, saver, type } = server();
  api.another(TITLE, 'Theirs');
  api.another(BRIEFING, 'Theirs too');
  type(TITLE, 'Mine');
  type(BRIEFING, 'Mine too');
  await vi.advanceTimersByTimeAsync(PAUSE);
  const [first, second] = saver.now().clash?.about ?? [];
  if (!first || !second) throw new Error('There are not two clashes');
  const { sent } = api;
  saver.choose(first, 'yours');
  await vi.advanceTimersByTimeAsync(5 * PAUSE);
  expect([api.sent, saver.now().at, saver.now().clash?.about]).toEqual([sent, 'clash', [second]]);
  expect(api.content.text.en).toEqual({ title: 'Theirs', briefing: 'Theirs too' });
  saver.choose(second, 'theirs');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
  expect(api.content.text.en).toEqual({ title: 'Mine', briefing: 'Theirs too' });
});

test('whoever goes on writing during a clash keeps the newest words, not those of when it was found', async () => {
  const { api, saver, type } = await clashing();
  type(TITLE, 'Mine, and longer');
  const [first] = saver.now().clash?.about ?? [];
  expect(first?.yours).toBe('Mine, and longer');
  if (first) saver.choose(first, 'yours');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(api.content.text.en?.title).toBe('Mine, and longer');
});

test('writing the same as the other person settles a clash, and it goes on saving', async () => {
  const { api, saver, type } = await clashing();
  type(TITLE, 'Theirs');
  expect(saver.now().clash).toBeUndefined();
  type(BRIEFING, 'More');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
  expect(api.content.text.en).toEqual({ title: 'Theirs', briefing: 'More' });
});

test('a fact that is removed during a clash about its words stays removed, whole', async () => {
  const fact: ScenarioContent['facts'][number] = { id: 'fact_1', visibility: 'hidden', guardTerms: { en: ['fell'] } };
  const { api, saver, type } = server();
  saver.change((content) => ({ ...content, facts: [fact] }));
  await vi.advanceTimersByTimeAsync(PAUSE);
  api.another(['facts', 'fact_1', 'guardTerms', 'en'], ['slipped']);
  type(['facts', 'fact_1', 'guardTerms', 'en'], ['tripped']);
  await vi.advanceTimersByTimeAsync(PAUSE);
  const [first] = saver.now().clash?.about ?? [];
  type(['facts', 'fact_1'], undefined);
  expect(saver.now().clash).toBeUndefined();
  // Somebody was quicker with the button than the page was with taking it away.
  if (first) saver.choose(first, 'theirs');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('saved');
  expect(api.content.facts).toEqual([]);
});

test('a save arrives and only its answer is lost: nobody clashes with themselves', async () => {
  const { api, saver, type } = server();
  api.loses = true;
  type(TITLE, 'A');
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(saver.now().at).toBe('failed');
  type(TITLE, 'AB');
  await vi.advanceTimersByTimeAsync(ASK_AGAIN);
  expect(saver.now()).toMatchObject({ at: 'saved' });
  expect(saver.now().clash).toBeUndefined();
  expect(api.content.text.en?.title).toBe('AB');
});
