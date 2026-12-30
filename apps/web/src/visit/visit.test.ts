// @vitest-environment happy-dom
import type { AttemptStart, AttemptView } from '@caresim/contracts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import type { Send } from '../api/data.ts';
import { deviceKeys } from './device-keys.ts';
import { createVisit, HEARTBEAT, type Visit } from './visit.ts';

const ID = '0193f2a0-7777-7abc-8def-012345678901';
const [KEY, NEW_KEY] = ['a'.repeat(64), 'b'.repeat(64)];
const WORDS = 'I asked him whether I may come in';
const AT = '2026-12-27T11:02:00.000Z';
const turn = { turnId: ID, n: 1, at: AT, text: WORDS, cue: 'wary' };
const FULL = {
  ...{ id: ID, kind: 'assigned', mode: 'independent', status: 'active', n: 1, language: 'en', mood: 2, cue: 'wary' },
  ...{ spokenTurns: 1, turns: [turn] },
} as const satisfies AttemptView;
const STARTED = {
  ...FULL,
  ...{ deviceKey: NEW_KEY, deviceNo: 2, briefing: 'A bath', opening: { text: 'Who is it?', cue: 'wary' } },
  scene: { room: 'bedroom', figures: ['joshi'] },
} satisfies AttemptStart;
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
function tab(
  answers: Answers,
  takeTab = browser(),
  keys: Pick<typeof deviceKeys, 'of' | 'keep' | 'forget'> = deviceKeys,
) {
  const sent: { id: string; key: string | undefined }[] = [];
  const answer = async (id: string, extra?: { device?: { key: string } | undefined }) => {
    sent.push({ id, key: extra?.device?.key });
    return answers[id]?.();
  };
  const visit = createVisit({
    ...{ id: ID, keys, takeTab },
    send: ((id, _, extra) => answer(id, extra)) as Send,
    follow: async (id, _, extra, hear) => {
      const how = await answer(id, extra);
      if (how === 'reacts, then fails') {
        hear({ event: 'cue', data: { cue: 'turns_away', description: 'He turns away', mood: 1 } } as never);
        throw new CallFailed('AI_BUSY', 'x');
      }
      const saved = { ...turn, turnId: `${ID.slice(0, -1)}2`, n: 2 };
      hear({ event: 'reply', data: { turn: saved, ended: null, closed: how === 'closes' } } as never);
    },
  });
  const close = visit.open();
  closing.push(close);
  return { visit, sent, close };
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
      'attempts.heartbeat': () => {
        throw moved();
      },
    });
    await isAt(visit, 'here');
    await expect(visit.say({ text: 'Namaste', input: 'text' })).rejects.toMatchObject({ code: 'TURN_LOST' });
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
    await expect(visit.say({ text: 'Saved', input: 'text' })).rejects.toMatchObject({ code: 'UNREACHABLE' });
    await vi.advanceTimersByTimeAsync(0);
    expect(visit.now()).toEqual({ at: 'here', attempt: two });
    expect(sent.at(-1)).toEqual({ id: 'attempts.get', key: KEY });
  });

  test('still no network: the page keeps what it has, and catches up with a later heartbeat', async () => {
    let isOff = false;
    const offline = (answer: unknown) => () => {
      if (isOff) throw new CallFailed('UNREACHABLE', 'x');
      return answer;
    };
    const { visit, all } = await begin({ 'attempts.turn': offline(undefined) });
    isOff = true;
    Object.assign(all, { 'attempts.get': offline(two), 'attempts.heartbeat': offline({ status: 'active', n: 2 }) });
    await expect(visit.say({ text: 'Saved', input: 'text' })).rejects.toMatchObject({ code: 'UNREACHABLE' });
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
    expect(visit.now()).toEqual({ at: 'here', attempt: FULL });
    isOff = false;
    await vi.advanceTimersByTimeAsync(HEARTBEAT);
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
    };
    const { visit, sent } = tab(answers);
    await isAt(visit, 'elsewhere');
    await visit.move({ secret: '123456', reason: 'closed_tab' });
    await expect(visit.say({ text: 'Hello?', input: 'text' })).rejects.toMatchObject({ code: 'TURN_IN_PROGRESS' });
    expect(visit.now()).toMatchObject({ at: 'here', attempt: { turns: [] } });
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

  test('his body goes back to how it was when a turn is not saved', async () => {
    const { visit } = await begin({ 'attempts.turn': () => 'reacts, then fails' });
    const seen: unknown[] = [];
    const lost = visit.say({ text: 'Hurry up', input: 'text' }, () => seen.push(visit.now()));
    await expect(lost).rejects.toMatchObject({ code: 'AI_BUSY' });
    expect(seen).toMatchObject([{ attempt: { mood: 1, cue: 'turns_away' } }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(visit.now()).toEqual({ at: 'here', attempt: FULL });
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
    expect(sent.slice(-2)).toEqual([
      { id: 'attempts.heartbeat', key: NEW_KEY },
      { id: 'attempts.turn', key: NEW_KEY },
    ]);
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
