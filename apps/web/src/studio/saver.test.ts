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
    ...{ rev: 3, content: empty, sent: 0, fails: [] as CallFailed[], took: 0 },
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
