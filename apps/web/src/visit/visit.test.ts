// @vitest-environment happy-dom
import type { AttemptStart, AttemptView } from '@caresim/contracts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import type { Send } from '../api/data.ts';
import { deviceKeys } from './device-keys.ts';
import { createVisit, HEARTBEAT, type Standing, type Visit } from './visit.ts';

const ID = '0193f2a0-7777-7abc-8def-012345678901';
const [KEY, NEW_KEY] = ['a'.repeat(64), 'b'.repeat(64)];
const WORDS = 'I asked him whether I may come in';
const AT = '2026-12-27T11:02:00.000Z';
const turn = { turnId: ID, n: 1, at: AT, text: WORDS, cue: 'wary' };
const FULL = {
  ...({ id: ID, kind: 'assigned', mode: 'independent', status: 'active' } as const),
  ...{ n: 1, language: 'en', mood: 2, cue: 'wary' },
  ...{ description: 'He looks away', spokenTurns: 1, turns: [turn] },
  ...{ briefing: 'A bath', opening: { text: 'Who is it?', cue: 'wary' } },
  scene: { room: 'bedroom', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
} satisfies AttemptView;
const STARTED = { ...FULL, deviceKey: NEW_KEY, deviceNo: 2 } satisfies AttemptStart;
const STUB = { id: ID, title: 'The bath', startedAt: AT, elsewhere: true } as const;
const moved = () => new CallFailed('DEVICE_MOVED', 'x', { at: AT });

/** The tabs of one browser: the first that asks has the visit, and the next one waits for it. */
function browser() {
  const waiting: (() => void)[] = [];
  return (_: string, onHeld: () => void) => {
    waiting.push(onHeld);
    if (waiting.length === 1) queueMicrotask(onHeld);
    return () => {
      const wasFirst = waiting[0] === onHeld;
      if (waiting.includes(onHeld)) waiting.splice(waiting.indexOf(onHeld), 1);
      if (wasFirst) waiting[0]?.();
    };
  };
}
type Answers = Partial<Record<string, () => unknown>>;
const closing: (() => void)[] = [];
/** One tab with the visit open, and what it sent. */
function tab(answers: Answers, takeTab = browser(), keys: Omit<typeof deviceKeys, 'forgetAll'> = deviceKeys) {
  const sent: { id: string; key: string | undefined }[] = [];
  const answer = async (id: string, extra?: { device?: { key: string } | undefined }) => {
    sent.push({ id, key: extra?.device?.key });
    return answers[id]?.();
  };
  /** The ID of each turn that was sent. */
  const turnIds: string[] = [];
  const bodies: unknown[] = [];
  const visit = createVisit({
    ...{ id: ID, keys, takeTab },
    send: ((id, _, extra) => answer(id, extra)) as Send,
    follow: async (id, sends, extra, hear) => {
      const { body } = sends as unknown as { body: { turnId: string } };
      turnIds.push(body.turnId);
      bodies.push(body);
      const how = await answer(id, extra);
      if (how === 'reacts, then fails') {
        hear({ event: 'cue', data: { cue: 'turns_away', description: 'He turns away', mood: 1 } } as never);
        throw new CallFailed('AI_BUSY', 'x');
      }
      const saved = { ...turn, turnId: `${ID.slice(0, -1)}2`, n: 2, ...(typeof how === 'object' ? how : {}) };
      const ended = how === 'ends' ? 'good' : null;
      hear({ event: 'reply', data: { turn: saved, ended, closed: how === 'closes' || how === 'ends' } } as never);
    },
  });
  const close = visit.open();
  closing.push(close);
  return { visit, sent, turnIds, bodies, close };
}
const notFound = () => {
  throw new CallFailed('NOT_FOUND', 'x');
};
/** Lets the time pass that it needs, and gives what comes of it. */
async function wait<T>(what: Promise<T>, ms: number): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms);
  return what;
}
const isAt = (visit: Visit, at: string) => vi.waitFor(() => expect(visit.now().at).toBe(at));
/** Everything the browser still has of the visit. */
const everything = (visit: Visit) => JSON.stringify([visit.now(), { ...sessionStorage }, { ...localStorage }]);

beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  for (const close of closing.splice(0)) close();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('INV-07 in the browser: the device that lost the visit', () => {
  const ways: Record<string, (visit: Visit) => unknown> = {
    'the heartbeat': () => vi.advanceTimersByTimeAsync(HEARTBEAT),
    'looking at the page again': () => document.dispatchEvent(new Event('visibilitychange')),
    'the network coming back': () => window.dispatchEvent(new Event('online')),
    'the next thing said': (visit) => visit.say({ text: 'Namaste', input: 'text' }),
  };
  test.each(Object.entries(ways))('%s says so, and not a word stays on the screen or in memory', async (_, hear) => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const answers: Answers = { 'attempts.get': () => FULL, 'attempts.heartbeat': () => ({ status: 'active', n: 1 }) };
    const { visit, sent } = tab(answers);
    await isAt(visit, 'here');
    expect(everything(visit)).toContain(WORDS);
    const refuse = () => {
      throw moved();
    };
    Object.assign(answers, { 'attempts.heartbeat': refuse, 'attempts.turn': refuse });
    await hear(visit);
    await isAt(visit, 'elsewhere');
    expect(visit.now()).toEqual({ at: 'elsewhere', movedAt: AT });
    expect(everything(visit)).not.toContain(WORDS);
    expect(everything(visit)).not.toContain(KEY);
    // And it is quiet from then on.
    const before = sent.length;
    await vi.advanceTimersByTimeAsync(4 * HEARTBEAT);
    expect(sent).toHaveLength(before);
  });

  test('a reply that comes after the move brings nothing back', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    let reply = () => {};
    const { visit } = tab({
      'attempts.get': () => FULL,
      'attempts.turn': () =>
        new Promise<void>((resolve) => {
          reply = resolve;
        }),
      'attempts.heartbeat': () => {
        throw moved();
      },
    });
    await isAt(visit, 'here');
    const heard: unknown[] = [];
    const said = visit.say({ text: 'Namaste', input: 'text' }, (one) => heard.push(one));
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    expect(visit.now().at).toBe('elsewhere');
    reply();
    await said;
    expect(heard).toEqual([]);
    expect(visit.now()).toEqual({ at: 'elsewhere', movedAt: AT });
  });

  test('and it brings nothing twice when the visit is back here by then', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    let reply = () => {};
    const answers: Answers = {
      'attempts.get': () => FULL,
      'attempts.move': () => STARTED,
      'attempts.turn': () =>
        new Promise<void>((resolve) => {
          reply = resolve;
        }),
      'attempts.heartbeat': () => {
        throw moved();
      },
    };
    const { visit } = tab(answers);
    await isAt(visit, 'here');
    const said = visit.say({ text: 'Namaste', input: 'text' });
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    await visit.move({ secret: '482915', reason: 'other' });
    expect(visit.now().at).toBe('here');
    reply();
    await said;
    expect(visit.now()).toMatchObject({ attempt: { n: 1, turns: [{ n: 1 }] } });
  });

  test('a turn that could not be saved asks at once whether the visit is still here', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const { visit } = tab({
      'attempts.get': () => FULL,
      'attempts.turn': () => {
        throw new CallFailed('TURN_LOST', 'x');
      },
      'attempts.savedTurn': () => {
        throw moved();
      },
    });
    await isAt(visit, 'here');
    void visit.say({ text: 'Namaste', input: 'text' }).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(visit.now()).toEqual({ at: 'elsewhere', movedAt: AT });
  });

  test('somebody else has signed in from another tab: nothing of the visit stays', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const { visit } = tab({
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => {
        throw new CallFailed('NOT_FOUND', 'x');
      },
    });
    await isAt(visit, 'here');
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    expect(visit.now().at).toBe('failed');
    expect(everything(visit)).not.toContain(WORDS);
  });
});

describe('an answer that was lost, or came late', () => {
  const two = {
    ...FULL,
    n: 2,
    mood: 4,
    turns: [turn, { ...turn, turnId: `${ID.slice(0, -1)}2`, n: 2, text: 'Saved' }],
  };
  const begin = async (answers: Answers) => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const all: Answers = {
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => ({ status: 'active', n: 1 }),
      ...answers,
    };
    const one = tab(all);
    await isAt(one.visit, 'here');
    return { ...one, all };
  };

  test('the stream breaks after the turn was saved: the page fetches it, and goes on from there', async () => {
    const { visit, all, sent } = await begin({
      'attempts.turn': () => {
        throw new CallFailed('UNREACHABLE', 'x');
      },
    });
    Object.assign(all, { 'attempts.get': () => two, 'attempts.heartbeat': () => ({ status: 'active', n: 2 }) });
    await wait(visit.say({ text: 'Saved', input: 'text' }), 2000);
    expect(visit.now()).toEqual({ at: 'here', attempt: two });
    expect(sent.filter(({ id }) => id === 'attempts.turn')).toHaveLength(1);
    expect(sent.slice(-3, -1).map(({ id }) => id)).toEqual(['attempts.savedTurn', 'attempts.get']);
  });

  test('no network: the words are kept, the page says why it waits, and it goes on when the network is back', async () => {
    let isOff = false;
    const offline = (answer: unknown) => () => {
      if (isOff) throw new CallFailed('UNREACHABLE', 'x');
      return answer;
    };
    const { visit, all } = await begin({ 'attempts.turn': offline(undefined) });
    isOff = true;
    Object.assign(all, { 'attempts.get': offline(two), 'attempts.heartbeat': offline({ status: 'active', n: 2 }) });
    Object.assign(all, { 'attempts.savedTurn': offline(undefined) });
    const said = { text: 'Saved', input: 'text' } as const;
    const saying = visit.say(said);
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    expect(visit.now()).toEqual({ at: 'here', attempt: FULL, saying: { said, trouble: 'noConnection' } });
    isOff = false;
    window.dispatchEvent(new Event('online'));
    await saying;
    expect(visit.now()).toEqual({ at: 'here', attempt: two });
  });

  test('INV-07 the tab was closed while he was thinking: his answer to that comes by itself, within 5 seconds', async () => {
    const before = { ...STARTED, n: 0, spokenTurns: 0, turns: [] };
    const answers: Answers = {
      'attempts.get': () => ({ ...STUB, sameBrowser: true }),
      'attempts.move': () => before,
      'attempts.heartbeat': () => ({ status: 'active', n: 0 }),
      'attempts.turn': () => {
        throw new CallFailed('TURN_IN_PROGRESS', 'x');
      },
      // It is about another turn than the one that is under way.
      'attempts.savedTurn': notFound,
    };
    const { visit, sent } = tab(answers);
    await isAt(visit, 'elsewhere');
    await visit.move({ secret: '123456', reason: 'closed_tab' });
    Object.assign(answers, { 'attempts.get': () => ({ ...before }) });
    await visit.say({ text: 'Hello?', input: 'text' });
    const back = { text: 'Hello?', error: { code: 'TURN_IN_PROGRESS' } };
    expect(visit.now()).toMatchObject({ at: 'here', attempt: { turns: [] }, back });
    Object.assign(answers, {
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => ({ status: 'active', n: 1 }),
      'attempts.turn': () => 'saved',
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(visit.now()).toMatchObject({ at: 'here', attempt: { n: 1, turns: [{ text: WORDS }] } });
    await visit.say({ text: 'Hello?', input: 'text' });
    expect(visit.now()).toMatchObject({ attempt: { n: 2 } });
    // From then on it is quiet again.
    const asked = sent.length;
    await vi.advanceTimersByTimeAsync(HEARTBEAT - 1000);
    expect(sent.length - asked).toBeLessThanOrEqual(1);
  });

  test('if that answer never comes, it stops asking so often after a minute', async () => {
    const { visit, sent } = tab({
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => ({ status: 'active', n: 1 }),
    });
    await isAt(visit, 'here');
    await vi.advanceTimersByTimeAsync(60_000 + HEARTBEAT);
    const asked = sent.length;
    await vi.advanceTimersByTimeAsync(4 * HEARTBEAT);
    expect(sent.length - asked).toBe(4);
  });

  test('a heartbeat that is older than the last turn does not open a visit that is over', async () => {
    let answer = (_: unknown) => {};
    const { visit } = await begin({
      'attempts.heartbeat': () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      'attempts.get': () => FULL,
      'attempts.turn': () => 'closes',
    });
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    await visit.say({ text: 'Goodbye', input: 'text' });
    expect(visit.now()).toMatchObject({ attempt: { status: 'completed', n: 2 } });
    answer({ status: 'active', n: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(visit.now()).toMatchObject({ attempt: { status: 'completed', n: 2 } });
  });

  test('the sentence of the ending is asked for once the last turn is saved, also when the network goes just then', async () => {
    const [LINE, over] = ['He agreed.', { ...FULL, n: 2, status: 'completed', endedAs: 'good' }];
    let isOnline = false;
    let isSaid = false;
    const get = () => {
      if (!isSaid) return FULL;
      if (!isOnline) throw new CallFailed('UNREACHABLE', 'x');
      return { ...over, ending: LINE };
    };
    const turn = () => {
      isSaid = true;
      return 'ends';
    };
    const { visit, sent } = await begin({ 'attempts.get': get, 'attempts.turn': turn });
    await visit.say({ text: 'Goodbye', input: 'text' });
    expect(visit.now()).toMatchObject({ attempt: { status: 'completed', endedAs: 'good' } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(visit.now()).not.toHaveProperty('attempt.ending');
    isOnline = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(visit.now()).toMatchObject({ attempt: { status: 'completed', ending: LINE } });
    const count = sent.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(count);
  });

  test('his body goes back to how it was when a turn is not saved', async () => {
    const { visit } = await begin({ 'attempts.turn': () => 'reacts, then fails' });
    const seen: unknown[] = [];
    const said = { text: 'Hurry up', input: 'text' } as const;
    void visit.say(said, () => seen.push(visit.now()));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toMatchObject([{ attempt: { mood: 1, cue: 'turns_away' } }]);
    expect(visit.now()).toEqual({ at: 'here', attempt: FULL, saying: { said, trouble: 'aiFails' } });
  });

  test('a page that the browser brings back begins again: another tab may have the visit by now', async () => {
    const { visit, all } = await begin({});
    all['attempts.get'] = () => STUB;
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(visit.now()).toEqual({ at: 'opening' });
    await isAt(visit, 'elsewhere');
    expect(everything(visit)).not.toContain(WORDS);
  });
});

describe('without the network', () => {
  test('nothing changes, and it is no move', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const { visit, sent } = tab({
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => {
        throw new CallFailed('UNREACHABLE', 'x');
      },
    });
    await isAt(visit, 'here');
    await vi.advanceTimersByTimeAsync(3 * HEARTBEAT);
    expect(sent.filter(({ id }) => id === 'attempts.heartbeat').length).toBeGreaterThanOrEqual(3);
    expect(visit.now()).toEqual({ at: 'here', attempt: FULL });
    expect(deviceKeys.of(ID)).toEqual({ key: KEY, no: 1 });
  });

  test('after a heartbeat that failed it asks again in 5 seconds, also when nobody says that the network is back', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    let isOff = true;
    const { visit } = tab({
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => {
        throw isOff ? new CallFailed('UNREACHABLE', 'x') : moved();
      },
    });
    await isAt(visit, 'here');
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    expect(visit.now().at).toBe('here');
    isOff = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(visit.now()).toEqual({ at: 'elsewhere', movedAt: AT });
  });

  test('a page that could not be loaded asks again by itself', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    let isOff = true;
    const { visit } = tab({
      'attempts.get': () => {
        if (isOff) throw new CallFailed('UNREACHABLE', 'x');
        return FULL;
      },
    });
    await isAt(visit, 'failed');
    isOff = false;
    await vi.advanceTimersByTimeAsync(6000);
    expect(visit.now().at).toBe('here');
  });
});

describe('one tab', () => {
  test('a copied tab says that the visit is in the other one, sends nothing, and takes over when that closes', async () => {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const takeTab = browser();
    const first = tab({ 'attempts.get': () => FULL }, takeTab);
    await isAt(first.visit, 'here');
    const copy = tab({ 'attempts.get': () => FULL }, takeTab);
    await isAt(copy.visit, 'otherTab');
    await copy.visit.say({ text: 'Namaste', input: 'text' });
    expect(copy.sent).toEqual([]);
    expect(everything(copy.visit)).not.toContain(WORDS);
    first.close();
    await isAt(copy.visit, 'here');
    expect(first.visit.now()).toEqual({ at: 'opening' });
  });

  test('two tabs both press "Carry on", and get the same key: only one can act', async () => {
    const takeTab = browser();
    // Each tab has a session storage of its own.
    const own = () => {
      const kept = new Map<string, { key: string; no: number }>();
      return {
        ...deviceKeys,
        of: (id: string) => kept.get(id),
        keep: (id: string, { deviceKey, deviceNo }: { deviceKey: string; deviceNo: number }) =>
          void kept.set(id, { key: deviceKey, no: deviceNo }),
        forget: (id: string) => void kept.delete(id),
      };
    };
    const answers = { 'attempts.get': () => STUB, 'attempts.move': () => STARTED };
    const tabs = [tab(answers, takeTab, own()), tab(answers, takeTab, own())];
    for (const { visit } of tabs) await isAt(visit, 'elsewhere');
    await Promise.all(tabs.map(({ visit }) => visit.move({ secret: '482915', reason: 'closed_tab' })));
    expect(tabs.map(({ visit }) => visit.now().at).toSorted()).toEqual(['here', 'otherTab']);
    expect(tabs.flatMap(({ sent }) => sent).filter(({ id }) => id === 'attempts.move')).toHaveLength(1);
  });

  test('a visit that is over can be read in every tab', async () => {
    const takeTab = browser();
    const answers = { 'attempts.get': () => ({ ...FULL, status: 'completed' }) };
    const tabs = [tab(answers, takeTab), tab(answers, takeTab)];
    for (const { visit } of tabs) await isAt(visit, 'here');
  });
});

describe('INV-08 what somebody says is never lost, and sent again with the same ID', () => {
  const SAID = { text: 'May I sit here?', input: 'text' } as const;
  const fails = (code: ConstructorParameters<typeof CallFailed>[0], details?: object) => () => {
    throw new CallFailed(code, 'x', details as never);
  };
  async function here(answers: Answers) {
    deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
    const all: Answers = {
      'attempts.get': () => FULL,
      'attempts.heartbeat': () => ({ status: 'active', n: 1 }),
      'attempts.savedTurn': notFound,
      ...answers,
    };
    const one = tab(all);
    await isAt(one.visit, 'here');
    return { ...one, all, now: () => one.visit.now() as Extract<Standing, { at: 'here' }> };
  }

  test('the database is away: again after 2, 4 and then every 8 seconds, and the page says so', async () => {
    const { visit, all, turnIds, now } = await here({ 'attempts.turn': fails('DB_UNAVAILABLE') });
    const saying = visit.say(SAID);
    const times: number[] = [];
    for (let second = 0; second < 31; second++) {
      const before = turnIds.length;
      await vi.advanceTimersByTimeAsync(second === 0 ? 0 : 1000);
      if (turnIds.length > before || second === 0) times.push(second);
    }
    expect(times).toEqual([0, 2, 6, 14, 22, 30]);
    expect(now()).toMatchObject({ attempt: { n: 1 }, saying: { said: SAID, trouble: 'cannotSave' } });
    all['attempts.turn'] = () => 'saved';
    await wait(saying, 8000);
    expect(new Set(turnIds).size).toBe(1);
    expect(now()).toMatchObject({ attempt: { n: 2 } });
    expect(now().saying).toBeUndefined();
  });

  test('every AI service is busy: longer and longer waits, because each try costs a call', async () => {
    const { visit, turnIds, now } = await here({ 'attempts.turn': fails('AI_BUSY') });
    void visit.say(SAID);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(turnIds).toHaveLength(4);
    expect(now().saying).toEqual({ said: SAID, trouble: 'aiFails' });
  });

  test('no call is left today: that is another trouble than a service that fails, and "Try again" does not wait', async () => {
    const { visit, all, turnIds, now } = await here({ 'attempts.turn': fails('AI_BUSY', { usedUp: true }) });
    void visit.say(SAID);
    await vi.advanceTimersByTimeAsync(0);
    expect(now().saying).toEqual({ said: SAID, trouble: 'usedUp' });
    all['attempts.turn'] = () => 'saved';
    visit.tryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(new Set(turnIds).size).toBe(1);
    expect(now().saying).toBeUndefined();
  });

  test('a second movement too soon waits and is sent, and nobody is told off', async () => {
    const { visit, all, turnIds, now } = await here({ 'attempts.turn': fails('RATE_LIMITED') });
    const doing = visit.say({ body: [{ event: 'came_to_level', source: 'button' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(now().saying?.trouble).toBeUndefined();
    all['attempts.turn'] = () => 'saved';
    await wait(doing, 1000);
    expect(turnIds).toHaveLength(2);
  });

  test('after 30 quiet minutes it goes on by itself, with the same turn', async () => {
    const answers: Answers = { 'attempts.turn': fails('INVALID_STATE', { status: 'paused' }) };
    const { visit, all, sent, turnIds, now } = await here(answers);
    all['attempts.resume'] = () => {
      all['attempts.turn'] = () => 'saved';
      return FULL;
    };
    await visit.say(SAID);
    expect(sent.map(({ id }) => id)).toContain('attempts.resume');
    expect([turnIds.length, new Set(turnIds).size, now().attempt.n]).toEqual([2, 1, 2]);
  });

  test('he is still at it, though the connection broke: it waits for his answer, and sends nothing twice', async () => {
    const answers: Answers = { 'attempts.turn': fails('UNREACHABLE'), 'attempts.savedTurn': fails('TURN_IN_PROGRESS') };
    const { visit, all, turnIds, now } = await here(answers);
    const saying = visit.say(SAID);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(now().saying).toEqual({ said: SAID });
    Object.assign(all, { 'attempts.savedTurn': () => turn, 'attempts.get': () => ({ ...FULL, n: 2 }) });
    await wait(saying, 2000);
    expect(turnIds).toHaveLength(1);
    expect(now().attempt.n).toBe(2);
  });

  test('something else was saved in its place: the words go back to the person', async () => {
    const { visit, all, turnIds, now } = await here({ 'attempts.turn': fails('TURN_OUT_OF_ORDER', { n: 2 }) });
    all['attempts.get'] = () => ({ ...FULL, n: 2 });
    await visit.say(SAID);
    expect([turnIds.length, now().attempt.n, now().saying]).toEqual([1, 2, undefined]);
    expect(now().back).toMatchObject({ text: SAID.text, error: { code: 'TURN_OUT_OF_ORDER' } });
  });

  describe('INV-08 words right after a movement that is not saved yet', () => {
    const DOWN = { body: [{ event: 'came_to_level', source: 'button' }] } as const;
    const off = fails('UNREACHABLE');

    test('stand on the page and in session storage at once, and are said after it', async () => {
      const { visit, all, turnIds, now } = await here({ 'attempts.turn': off });
      const moving = visit.say({ body: [...DOWN.body] });
      const saying = visit.say(SAID);
      await vi.advanceTimersByTimeAsync(0);
      expect(now().saying).toEqual({ said: SAID, trouble: 'noConnection' });
      expect(deviceKeys.unsavedOf(ID)).toMatchObject({ text: SAID.text });
      all['attempts.turn'] = () => 'saved';
      await wait(moving, 2000);
      await saying;
      expect(new Set(turnIds).size).toBe(2);
      expect([now().saying, deviceKeys.unsavedOf(ID)]).toEqual([undefined, undefined]);
    });

    test('are said after a refresh, also if the movement was saved meanwhile', async () => {
      const { visit, close } = await here({ 'attempts.turn': off });
      void visit.say({ body: [...DOWN.body] });
      void visit.say(SAID);
      await vi.advanceTimersByTimeAsync(0);
      close();
      const again = tab({
        'attempts.get': () => ({ ...FULL, n: 2 }),
        'attempts.heartbeat': () => ({ status: 'active', n: 2 }),
        'attempts.savedTurn': notFound,
        'attempts.turn': () => 'saved',
      });
      await isAt(again.visit, 'here');
      await vi.advanceTimersByTimeAsync(0);
      expect(again.bodies).toMatchObject([{ n: 2, text: SAID.text }]);
    });
  });

  test('INV-08 it broke after it was saved: the words do not come back a second time', async () => {
    const { visit, all, now } = await here({ 'attempts.turn': fails('INTERNAL') });
    const saying = visit.say(SAID);
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(all, { 'attempts.savedTurn': () => turn, 'attempts.get': () => ({ ...FULL, n: 2 }) });
    await wait(saying, 2000);
    expect([now().attempt.n, now().back]).toEqual([2, undefined]);
  });

  test('the hint and the nudge are those of the last turn, or none', async () => {
    const nudge = { afterMs: 20_000, cue: 'looks_up', description: 'He looks up.' };
    const { visit, all, now } = await here({
      'attempts.get': () => ({ ...FULL, hint: 'The first.', nudge }),
      'attempts.turn': () => 'saved',
    });
    expect(now().attempt.hint).toBe('The first.');
    all['attempts.turn'] = () => ({ hint: 'The second.' });
    await visit.say(SAID);
    expect(now().attempt).toMatchObject({ n: 2, hint: 'The second.' });
    expect(now().attempt.nudge).toBeUndefined();
    all['attempts.turn'] = () => 'saved';
    await visit.say(SAID);
    expect(now().attempt.hint).toBeUndefined();
  });

  describe('also when the page goes away', () => {
    const off = fails('UNREACHABLE');
    /** The page is loaded again in the same tab: only session storage stays. */
    async function again(before: Awaited<ReturnType<typeof here>>, answers: Answers) {
      before.close();
      const all = { ...before.all, ...answers };
      const next = tab(all);
      await isAt(next.visit, 'here');
      await vi.advanceTimersByTimeAsync(0);
      return { ...next, all, now: () => next.visit.now() as Extract<Standing, { at: 'here' }> };
    }
    async function lostNetwork() {
      const before = await here({ 'attempts.turn': off });
      void before.visit.say(SAID);
      await vi.advanceTimersByTimeAsync(0);
      return before;
    }

    test('INV-08 a refresh without a network: the words are sent again with the same ID, and then forgotten', async () => {
      const before = await lostNetwork();
      const { turnIds, now, visit } = await again(before, { 'attempts.turn': () => 'saved' });
      expect(new Set([...before.turnIds, ...turnIds]).size).toBe(1);
      expect([turnIds.length, now().attempt.n, now().saying]).toEqual([1, 2, undefined]);
      expect(deviceKeys.unsavedOf(ID)).toBeUndefined();
      await visit.say(SAID);
      expect(new Set(turnIds).size).toBe(2);
    });

    test('INV-08 it was saved after all: nothing is sent twice', async () => {
      const before = await lostNetwork();
      const saved = { 'attempts.savedTurn': () => turn, 'attempts.get': () => ({ ...FULL, n: 2 }) };
      const { turnIds, now } = await again(before, saved);
      expect([turnIds.length, now().attempt.n, now().back]).toEqual([0, 2, undefined]);
      expect(deviceKeys.unsavedOf(ID)).toBeUndefined();
    });

    test('INV-08 he was still at it: the page waits for his answer', async () => {
      const before = await lostNetwork();
      const { turnIds, all, now } = await again(before, { 'attempts.savedTurn': fails('TURN_IN_PROGRESS') });
      expect(now().saying).toEqual({ said: SAID });
      Object.assign(all, { 'attempts.savedTurn': () => turn, 'attempts.get': () => ({ ...FULL, n: 2 }) });
      await vi.advanceTimersByTimeAsync(2000);
      expect([turnIds.length, now().attempt.n, now().saying]).toEqual([0, 2, undefined]);
    });

    test('INV-08 stopped for today with words that are not saved: they are said after the break', async () => {
      const before = await lostNetwork();
      const { visit, turnIds, now } = await again(before, {
        'attempts.turn': () => 'saved',
        'attempts.get': () => ({ ...FULL, status: 'paused' }),
        'attempts.heartbeat': () => ({ status: now().attempt.status, n: now().attempt.n }),
        'attempts.resume': () => FULL,
      });
      await vi.advanceTimersByTimeAsync(10_000);
      expect([turnIds.length, now().saying]).toEqual([0, { said: SAID }]);
      await visit.goBack();
      await vi.advanceTimersByTimeAsync(2000);
      expect(turnIds).toEqual([before.turnIds[0]]);
      expect(now().attempt.n).toBe(2);
    });

    test('INV-08 they cannot be said any more: they are back for the person, also after another refresh', async () => {
      const newer = {
        'attempts.turn': fails('TURN_OUT_OF_ORDER', { n: 2 }),
        'attempts.get': () => ({ ...FULL, n: 2 }),
      };
      const first = await again(await lostNetwork(), newer);
      expect(first.now().back).toMatchObject({ text: SAID.text, error: { code: 'TURN_OUT_OF_ORDER' } });
      const second = await again(first, {});
      expect([second.turnIds.length, second.now().back]).toEqual([0, { text: SAID.text }]);
      second.visit.dropBack();
      expect([deviceKeys.unsavedOf(ID), second.now().back]).toEqual([undefined, undefined]);
    });

    test('INV-07 another device has the visit now: the words are gone from this one', async () => {
      const before = await lostNetwork();
      before.all['attempts.heartbeat'] = () => {
        throw moved();
      };
      await vi.advanceTimersByTimeAsync(HEARTBEAT);
      expect(before.visit.now().at).toBe('elsewhere');
      expect(sessionStorage).toHaveLength(0);
    });
  });

  describe('a break', () => {
    test('begins at once while he is still answering, and his answer is not lost', async () => {
      const inTheMiddle = Promise.withResolvers<string>();
      const { visit, all, now } = await here({
        'attempts.turn': () => inTheMiddle.promise,
        'attempts.pause': fails('TURN_IN_PROGRESS'),
      });
      const saying = visit.say(SAID);
      const resting = visit.rest();
      expect(now().resting).toBe(true);
      await vi.advanceTimersByTimeAsync(4000);
      inTheMiddle.resolve('saved');
      await saying;
      all['attempts.pause'] = () => ({ ...now().attempt, status: 'paused' });
      await wait(resting, 2000);
      expect(now()).toMatchObject({ resting: true, attempt: { n: 2, status: 'paused' } });
      all['attempts.resume'] = () => ({ ...now().attempt, status: 'active' });
      await visit.goBack();
      expect(now()).toMatchObject({ resting: undefined, attempt: { n: 2, status: 'active' } });
    });

    test('is not undone by a turn that comes later than it: he answers when they are back', async () => {
      const paused = fails('INVALID_STATE', { status: 'paused' });
      const { visit, all, sent, now } = await here({ 'attempts.turn': paused });
      all['attempts.pause'] = () => ({ ...now().attempt, status: 'paused' });
      const saying = visit.say(SAID);
      await visit.rest();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(sent.map(({ id }) => id)).not.toContain('attempts.resume');
      expect(now()).toMatchObject({ resting: true, saying: { said: SAID } });
      Object.assign(all, {
        'attempts.resume': () => ({ ...now().attempt, status: 'active' }),
        'attempts.turn': () => 'saved',
      });
      await visit.goBack();
      await wait(saying, 2000);
      expect(now().attempt.n).toBe(2);
    });

    test('begins without a network too, and nothing is said for anybody until they come back', async () => {
      const off = fails('UNREACHABLE');
      const { visit, all, turnIds, now } = await here({ 'attempts.turn': off, 'attempts.pause': off });
      const saying = visit.say(SAID);
      await vi.advanceTimersByTimeAsync(0);
      void visit.rest();
      Object.assign(all, {
        'attempts.turn': () => 'saved',
        'attempts.pause': () => ({ ...FULL, status: 'paused' }),
        'attempts.heartbeat': () => ({ status: now().attempt.status, n: now().attempt.n }),
      });
      await vi.advanceTimersByTimeAsync(30_000);
      expect([turnIds.length, now().resting, now().attempt.status]).toEqual([1, true, 'paused']);
      all['attempts.resume'] = () => FULL;
      await visit.goBack();
      await wait(saying, 2000);
      expect([new Set(turnIds).size, now().attempt.n]).toEqual([1, 2]);
    });
  });

  describe('the end', () => {
    const over = (status: string) => () => ({ ...FULL, status });

    test('real help: no turn is waited for, the visit stops, and words that were not saved are gone', async () => {
      const { visit, all, bodies, now, sent } = await here({ 'attempts.turn': fails('UNREACHABLE') });
      void visit.say(SAID);
      await vi.advanceTimersByTimeAsync(0);
      expect(everything(visit)).toContain(SAID.text);
      // The server cannot be reached yet: it is asked until it knows, and nothing else is sent meanwhile.
      all['attempts.pause'] = fails('UNREACHABLE');
      const stopped = visit.stopForHelp();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(now().attempt.status).toBe('active');
      all['attempts.pause'] = over('stopped');
      await wait(stopped, 10_000);
      expect(now().attempt.status).toBe('stopped');
      expect(everything(visit)).not.toContain(SAID.text);
      expect(bodies).toHaveLength(1);
      const count = sent.length;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(count);
    });

    test('real help: going to another page before the server knows it does not end the asking', async () => {
      const { visit, all, sent, close } = await here({});
      const asked = () => sent.filter(({ id }) => id === 'attempts.pause');
      // An end, so that asking without a rest fails here and does not go on for ever.
      all['attempts.pause'] = () => (asked().length > 20 ? over('stopped')() : fails('UNREACHABLE')());
      const stopped = visit.stopForHelp();
      await vi.advanceTimersByTimeAsync(100);
      close();
      // Again after 2, 4 and 8 seconds, as on the page of the visit, and not without a rest.
      await vi.advanceTimersByTimeAsync(15_000);
      expect(asked()).toEqual([1, 2, 3, 4].map(() => ({ id: 'attempts.pause', key: KEY })));
      all['attempts.pause'] = over('stopped');
      await wait(stopped, 10_000);
      expect(asked()).toHaveLength(5);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked()).toHaveLength(5);
    });

    test('INV-07 given up while the page still asks what became of the words: they do not come back', async () => {
      const { visit, all, sent } = await here({ 'attempts.turn': fails('INTERNAL') });
      // The second time it fails, the words would go back to the person, once this is known.
      let isKnown = () => {};
      const asks = () => sent.filter(({ id }) => id === 'attempts.savedTurn').length;
      const noSuchTurn = () => new CallFailed('NOT_FOUND', 'x');
      all['attempts.savedTurn'] = () => {
        if (asks() === 1) throw noSuchTurn();
        return new Promise((_, no) => {
          isKnown = () => no(noSuchTurn());
        });
      };
      void visit.say(SAID);
      await vi.advanceTimersByTimeAsync(2100);
      expect(asks()).toBe(2);
      all['attempts.abandon'] = over('abandoned');
      await visit.end('attempts.abandon', 'code');
      isKnown();
      await vi.advanceTimersByTimeAsync(100);
      expect(everything(visit)).not.toContain(SAID.text);
    });

    test('real help after the end changes nothing, and another device keeps the visit', async () => {
      const { visit, all, now } = await here({ 'attempts.pause': fails('INVALID_STATE', { status: 'completed' }) });
      all['attempts.get'] = over('completed');
      await wait(visit.stopForHelp(), 100);
      expect(now().attempt.status).toBe('completed');
      const other = await here({ 'attempts.pause': () => Promise.reject(moved()) });
      await wait(other.visit.stopForHelp(), 100);
      expect(other.visit.now().at).toBe('elsewhere');
    });

    test('finishing and giving up are sent once, with the key, and take unsaved words along', async () => {
      for (const [route, status] of [
        ['attempts.finish', 'completed'],
        ['attempts.abandon', 'abandoned'],
      ] as const) {
        const { visit, all, sent, now } = await here({ 'attempts.turn': fails('UNREACHABLE') });
        void visit.say(SAID);
        await vi.advanceTimersByTimeAsync(0);
        all[route] = over(status);
        await visit.end(route, 'code');
        expect(now()).toEqual({ at: 'here', attempt: { ...FULL, status } });
        expect(everything(visit)).not.toContain(SAID.text);
        expect(sent.filter(({ id }) => id === route)).toEqual([{ id: route, key: KEY }]);
        for (const close of closing.splice(0)) close();
      }
    });

    test('when the answer to it was lost, the page finds out whether it was done', async () => {
      const { visit, all, now } = await here({});
      expect(await visit.askIfOver()).toBe(false);
      all['attempts.get'] = over('completed');
      expect(await visit.askIfOver()).toBe(true);
      expect(now().attempt.status).toBe('completed');
    });
  });
});

describe('bringing it here', () => {
  test('keeps the key in session storage only, and says it with every call', async () => {
    const { visit, sent } = tab({
      'attempts.get': () => STUB,
      'attempts.move': () => STARTED,
      'attempts.heartbeat': () => ({ status: 'active', n: 1 }),
    });
    await isAt(visit, 'elsewhere');
    expect(visit.now()).toEqual({ at: 'elsewhere', startedAt: AT, sameBrowser: false });
    await visit.move({ secret: '482915', reason: 'battery' });
    expect(visit.now().at).toBe('here');
    expect(JSON.stringify(visit.now())).not.toContain(NEW_KEY);
    expect(deviceKeys.of(ID)).toEqual({ key: NEW_KEY, no: 2 });
    expect(localStorage).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    await visit.say({ text: 'Namaste', input: 'text' });
    const ids = sent.slice(2);
    expect(ids).toContainEqual({ id: 'attempts.turn', key: NEW_KEY });
    expect(new Set(ids.map(({ key }) => key))).toEqual(new Set([NEW_KEY]));
    expect(visit.now()).toMatchObject({ attempt: { n: 2, turns: [{ n: 1 }, { n: 2 }] } });
  });

  test('a wrong PIN is thrown, and another tab may try', async () => {
    const takeTab = browser();
    const wrong = new CallFailed('BAD_CREDENTIALS', 'x', { triesLeft: 4 });
    const answers: Answers = {
      'attempts.get': () => STUB,
      'attempts.move': () => {
        throw wrong;
      },
    };
    const [first, second] = [tab(answers, takeTab), tab(answers, takeTab)];
    for (const { visit } of [first, second]) await isAt(visit, 'elsewhere');
    await expect(first.visit.move({ secret: '000000', reason: 'battery' })).rejects.toBe(wrong);
    expect(first.visit.now().at).toBe('elsewhere');
    answers['attempts.move'] = () => STARTED;
    await second.visit.move({ secret: '482915', reason: 'battery' });
    expect(second.visit.now().at).toBe('here');
  });

  test('another device was faster: it says when, and a second press moves it', async () => {
    let isFaster = true;
    const { visit } = tab({
      'attempts.get': () => STUB,
      'attempts.move': () => {
        if (isFaster) throw moved();
        return STARTED;
      },
    });
    await isAt(visit, 'elsewhere');
    await visit.move({ secret: '482915', reason: 'battery' });
    expect(visit.now()).toEqual({ at: 'elsewhere', movedAt: AT });
    isFaster = false;
    await visit.move({ secret: '482915', reason: 'battery' });
    expect(visit.now().at).toBe('here');
  });
});

test('signing out takes the keys of all visits away, and nothing else', () => {
  deviceKeys.keep(ID, { deviceKey: KEY, deviceNo: 1 });
  sessionStorage.setItem('other', 'stays');
  deviceKeys.forgetAll();
  expect({ ...sessionStorage }).toEqual({ other: 'stays' });
});
