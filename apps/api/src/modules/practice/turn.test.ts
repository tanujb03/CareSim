import type { TurnInput } from '@caresim/contracts';
import { recompute, replay } from '@caresim/engine';
import { type ClientSession, type Db, MongoClient, type ServerSessionId } from 'mongodb';
import { afterAll, afterEach, describe, expect, inject, test } from 'vitest';
import { setNow } from '../../clock.ts';
import type { AttemptDoc, TurnDoc, VersionDoc } from '../../data/collections.ts';
import { connectTo } from '../../data/connect.ts';
import { migrate } from '../../data/migrations.ts';
import type { Device } from '../../http/device.ts';
import { toApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { newToken } from '../../keyed.ts';
import { attemptOf, BATH, deviceDoc, saveVersion } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { silentDatabase } from '../../test/silent.ts';
import { createAttempts, hashOfKey } from './attempts.ts';
import { type Minds, standIn } from './minds.ts';
import type { PracticeParts } from './service.ts';
import { createTurn, TURN_TIMES, type TurnReply } from './turn.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
afterEach(() => setNow());
afterAll(() => database.close());

const LIMIT = { timeout: 30_000 };
const attempts = () => db.collection<AttemptDoc>('attempts');
const identity = {} as PracticeParts['identity']; // Taking a turn never asks it anything.
type Said = { event: 'accepted' | 'cue' | 'reply'; data: unknown };
type Outcome = { code: string; said: Said[]; reply?: TurnReply; details?: unknown };
/** A key for a device, and what the database holds of it. */
const newDevice = (no = 1) => {
  const key = hashOfKey(newToken());
  return { device: { key, no }, saved: deviceDoc({ key, no }) };
};

/** Someone in the middle of a visit, with an AI that answers from a table. */
async function visit(more: Partial<AttemptDoc> = {}, version: Partial<VersionDoc> = {}) {
  const [centreId, userId] = [newId(), newId()];
  const scenario = await saveVersion(db, centreId, version);
  const { device, saved } = newDevice();
  const doc = attemptOf(scenario, { centreId, traineeId: userId, device: saved, openKey: `f:${newId()}`, ...more });
  await attempts().insertOne(doc);
  const caller: Session = { userId, centreId, roles: ['trainee'] };
  const id = doc._id;

  type How = {
    minds?: Minds;
    times?: Partial<typeof TURN_TIMES>;
    device?: Device | undefined;
    on?: Partial<PracticeParts>;
  };
  async function send(asked: Partial<TurnInput> & { n: number }, how: How = {}): Promise<Outcome> {
    const parts = { ...database, identity, minds: how.minds ?? standIn(), ...how.on };
    const { take } = createTurn(parts, { ...TURN_TIMES, ...how.times });
    const said: Said[] = [];
    const turn: TurnInput = { turnId: newId(), ...(asked.body ? {} : words('Namaste')), ...asked };
    const hear = (event: Said['event']) => (data: unknown) => void said.push({ event, data });
    const to = { accepted: hear('accepted'), cue: hear('cue'), reply: hear('reply') };
    try {
      await take(caller, id, 'device' in how ? how.device : device, turn, to);
    } catch (error) {
      const { code, details } = toApiError(error);
      return { code, said, ...(details ? { details } : {}) };
    }
    return { code: 'ok', said, reply: said.find(({ event }) => event === 'reply')?.data as TurnReply };
  }
  const history = () => db.collection<TurnDoc>('turns').find({ attemptId: id }).sort({ n: 1 }).toArray();
  const now = async () => (await attempts().findOne({ _id: id })) as AttemptDoc;
  /** One history: no gap, no double, and the attempt knows how long it is (INV-06). */
  async function isWhole(turns: number) {
    const [all, saved] = [await history(), await now()];
    expect(all.map(({ n }) => n)).toEqual(Array.from({ length: turns }, (_, i) => i + 1));
    expect([saved.n, saved.garland.length]).toEqual([turns, turns]);
    expect(new Set(all.map(({ turnId }) => turnId)).size).toBe(turns);
    if (all.length > 0) expect(saved.state).toEqual(all.at(-1)?.state);
  }
  /** As "Continue here" will do it (S3-03). */
  async function move(): Promise<Device> {
    const next = newDevice((await now()).device.no + 1);
    await attempts().updateOne({ _id: id }, { $set: { device: next.saved }, $unset: { claim: '' } });
    return next.device;
  }
  return { id, caller, device, scenario, send, history, now, isWhole, move };
}
const words = (text: string) => ({ text, input: 'text' as const });
const pause = (ms: number) => new Promise<void>((later) => setTimeout(later, ms));
/** An AI that waits for us. */
function held(after: Minds = standIn()) {
  let go = () => {};
  let began = () => {};
  const waits = new Promise<void>((resolve) => {
    go = resolve;
  });
  const listening = new Promise<void>((resolve) => {
    began = resolve;
  });
  const minds: Minds = {
    async listen(...asked) {
      began();
      await waits;
      return after.listen(...asked);
    },
    reply: after.reply,
  };
  return { minds, listening, go };
}

describe('a turn', () => {
  test('is heard, played by the rules, answered and saved, in this order', async () => {
    const { send, history, now, isWhole } = await visit();
    const { said, reply } = await send({ n: 0, ...words('May I sit here? Asked permission.') });
    expect(said.map(({ event }) => event)).toEqual(['accepted', 'cue', 'reply']);
    expect(said[1]?.data).toEqual({ cue: 'wary', description: BATH.text.en?.stages?.refusing?.cue, mood: 3 });
    const line = BATH.text.en?.stages?.refusing?.fallback?.[0];
    expect(reply).toMatchObject({
      turn: { n: 1, cue: 'wary', reply: { text: line, language: 'en' } },
      ended: null,
      closed: false,
    });
    const [turn] = await history();
    expect(turn).toMatchObject({
      ...{ n: 1, engine: '1', flower: 'bloom', reply: { text: line, prepared: true } },
      events: [{ event: 'asked_permission', quote: 'asked permission', applied: true }],
      ran: [{ rule: 'asks_first', event: 'asked_permission' }],
    });
    const doc = await now();
    expect(doc).toMatchObject({ n: 1, spokenTurns: 1, garland: ['bloom'], state: { vars: { trust: 5 }, turn: 1 } });
    expect(doc).not.toHaveProperty('claim');
    await isWhole(1);
  });

  test('INV-01 INV-02 the browser hears no event, no number and no reason', async () => {
    const { send } = await visit();
    const { said } = await send({ n: 0, ...words('asked permission') });
    expect(JSON.stringify(said)).not.toMatch(/asked_permission|trust|distress|because|flower|bloom|prepared|refusing/);
  });

  test('INV-03 an event without a quote in the trainee’s words is thrown away', async () => {
    const { send, history } = await visit();
    const minds: Minds = {
      ...standIn(),
      listen: async () => [{ event: 'asked_permission', quote: 'may I come in', certainty: 'clear' }],
    };
    await send({ n: 0, ...words('Take your bath now.') }, { minds });
    expect((await history())[0]?.events.map(({ event }) => event)).toEqual(['quiet']);
  });

  test('INV-08 he answers only once it is saved, and not at all if it could not be saved', async () => {
    const { id, caller, device, history, send, move } = await visit();
    let first: Promise<unknown[]> | undefined;
    const to = {
      accepted: () => undefined,
      cue: () => undefined,
      reply: () => {
        first = history();
      },
    };
    const { take } = createTurn({ ...database, identity, minds: standIn() });
    await take(caller, id, device, { turnId: newId(), n: 0, ...words('Hello') }, to);
    expect(await first).toHaveLength(1);

    const { minds, listening, go } = held();
    const lost = send({ n: 1 }, { minds });
    await listening;
    await move();
    go();
    const { code, said } = await lost;
    expect([code, said.map(({ event }) => event)]).toEqual(['TURN_LOST', ['accepted', 'cue']]);
    expect(await history()).toHaveLength(1);
  });

  test('INV-16 a visit is shown and played again from the database alone', async () => {
    const { send, history, scenario } = await visit();
    for (const [n, text] of ['asked permission', 'acknowledged feeling', 'rushed', 'gave time'].entries())
      expect((await send({ n, ...words(text) })).code).toBe('ok');
    const turns = await history();
    expect(replay(turns).map(({ n }) => n)).toEqual([1, 2, 3, 4]);
    expect(recompute(scenario.content, turns)).toEqual([]);
  });

  test('without words: no AI is asked, he says nothing, and it does not count towards 30', async () => {
    const { send, now, history } = await visit({ spokenTurns: 29, n: 0 });
    const never = async () => {
      throw new Error('Nobody may ask an AI');
    };
    const body = [{ event: 'came_to_level' as const, source: 'button' as const }];
    const { code, reply } = await send({ n: 0, body }, { minds: { listen: never, reply: never } });
    expect([code, reply?.turn.reply, reply?.turn.body]).toEqual(['ok', undefined, body]);
    expect(await now()).toMatchObject({ n: 1, spokenTurns: 29, status: 'active' });
    expect((await history())[0]?.events.map(({ event }) => event)).toEqual(['came_to_level']);
  });

  test('an ending completes the visit. The same turn sent again still gets its answer', async () => {
    const { send, now, scenario } = await visit();
    const ends = scenario.content.rules.find(
      ({ on, when, do: does }) => on !== 'auto' && !when && does.some((one) => 'end' in one),
    );
    const event = ends?.on ?? '';
    expect(event).not.toBe('');
    const turn = { turnId: newId(), n: 0, ...words(event.replaceAll('_', ' ')) };
    const { reply } = await send(turn);
    expect(reply?.ended).not.toBeNull();
    expect(reply?.closed).toBe(true);
    const doc = await now();
    expect([doc.status, doc.endedAs]).toEqual(['completed', reply?.ended]);
    expect(doc).not.toHaveProperty('openKey');
    expect((await send(turn)).reply).toEqual(reply);
    expect(await send({ n: 1 })).toMatchObject({ code: 'INVALID_STATE', details: { status: 'completed' } });
  });

  test('the 30th turn with words closes the visit, also after many without', async () => {
    const closings: boolean[] = [];
    const minds: Minds = {
      ...standIn(),
      reply: async ({ closing }) => {
        closings.push(closing);
        return 'Hmm.';
      },
    };
    const state = {
      ...attemptOf(await saveVersion(db, newId()), { centreId: newId(), traineeId: newId() }).state,
      turn: 60,
    };
    const { send, now } = await visit({ spokenTurns: 28, state });
    const before = { turnId: newId(), n: 0, ...words('Hello') };
    expect((await send(before, { minds })).reply?.closed).toBe(false);
    expect((await now()).status).toBe('active');
    const { reply } = await send({ n: 1, ...words('Hello') }, { minds });
    expect(reply).toMatchObject({ ended: null, closed: true, turn: { reply: { text: 'Hmm.' } } });
    // The one before it, sent again now, was not the last.
    expect((await send(before, { minds })).reply?.closed).toBe(false);
    expect(await now()).toMatchObject({ status: 'completed', spokenTurns: 30 });
    expect(closings).toEqual([false, true]);
  });

  test('PHOTO_NEEDED until there is one', async () => {
    const { send, id, caller } = await visit({ needsPhoto: true });
    expect((await send({ n: 0 })).code).toBe('PHOTO_NEEDED');
    await db.collection('photos').insertOne({ attemptId: id, centreId: caller.centreId, deleteBy: new Date() });
    expect((await send({ n: 0 })).code).toBe('ok');
  });
});

describe('a movement without words (SDD 9.4)', () => {
  const sat = { event: 'came_to_level' as const, source: 'camera' as const };
  const left = { event: 'gave_space' as const, source: 'key' as const };

  test('is never "quiet", also if the scenario knows nothing about it, and it adds a flower', async () => {
    const { send, history, now } = await visit();
    expect((await send({ n: 0, body: [{ event: 'moved_away', source: 'button' }] })).code).toBe('ok');
    const [turn] = await history();
    expect(turn?.events).toEqual([{ event: 'moved_away', from: 'body', source: 'button', applied: true }]);
    expect(turn).not.toHaveProperty('text');
    expect(turn).not.toHaveProperty('reply');
    expect(await now()).toMatchObject({ n: 1, spokenTurns: 0, garland: ['half'], state: { turn: 1 } });
  });

  test('at most one every 3 seconds. Words never wait for that', async () => {
    const start = Date.now();
    setNow(new Date(start));
    const { send, isWhole } = await visit();
    const first = { turnId: newId(), n: 0, body: [sat] };
    expect((await send(first)).code).toBe('ok');
    expect(await send({ n: 1, body: [left] })).toEqual({ code: 'RATE_LIMITED', said: [] });
    // The one before, sent again, is no new movement.
    expect((await send(first)).code).toBe('ok');
    expect((await send({ n: 1, body: [left], ...words('I will sit there') })).code).toBe('ok');
    setNow(new Date(start + 2999));
    expect((await send({ n: 2, body: [sat] })).code).toBe('RATE_LIMITED');
    setNow(new Date(start + 3000));
    expect((await send({ n: 2, body: [sat] })).code).toBe('ok');
    await isWhole(3);
  });

  test('two at the same moment: one is taken', async () => {
    const { send, isWhole } = await visit();
    const codes = (await Promise.all([send({ n: 0, body: [sat] }), send({ n: 0, body: [left] })])).map(
      ({ code }) => code,
    );
    expect(codes.filter((code) => code === 'ok')).toHaveLength(1);
    await isWhole(1);
  });

  test('comes before the words of the same turn', async () => {
    const { send, history } = await visit();
    await send({ n: 0, body: [sat], ...words('asked permission') });
    expect((await history())[0]?.events.map(({ event }) => event)).toEqual(['came_to_level', 'asked_permission']);
  });
});

describe('when an AI fails', () => {
  test('AI_BUSY if nobody can listen: nothing is saved, and the same turn can be sent again at once', async () => {
    const { send, isWhole } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('Hello') };
    const deaf: Minds = {
      ...standIn(),
      listen: async () => {
        throw new Error('429');
      },
    };
    const { code, said } = await send(turn, { minds: deaf });
    expect([code, said.map(({ event }) => event)]).toEqual(['AI_BUSY', ['accepted']]);
    await isWhole(0);
    expect((await send(turn)).code).toBe('ok');
    await isWhole(1);
  });

  test('a listener who never answers is given up when the time for AI is over', LIMIT, async () => {
    const { send } = await visit();
    const { minds } = held();
    expect((await send({ n: 0 }, { minds, times: { ai: 100 } })).code).toBe('AI_BUSY');
    expect((await send({ n: 0 })).code).toBe('ok');
  });

  test('a prepared line if he does not answer in time, and it is marked', LIMIT, async () => {
    const { send, history } = await visit();
    const minds: Minds = { ...standIn(), reply: () => new Promise(() => undefined) };
    expect((await send({ n: 0 }, { minds, times: { ai: 100 } })).code).toBe('ok');
    expect((await history())[0]?.reply).toMatchObject({ prepared: true });
  });
});

describe('why this is safe (SDD 9.1)', () => {
  test('Browser sends the same turn twice: one is saved; the other gets the same answer', LIMIT, async () => {
    const { send, isWhole } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('asked permission') };
    const all = await Promise.all(Array.from({ length: 20 }, () => send(turn, { minds: standIn({ delay: 30 }) })));
    const [first] = all.filter(({ code }) => code === 'ok');
    expect(first).toBeDefined();
    // Whoever came while it was worked on asks again a little later.
    for (const { code } of all) expect(['ok', 'TURN_IN_PROGRESS']).toContain(code);
    for (const again of [...all.filter(({ code }) => code === 'ok'), await send(turn), await send(turn)])
      expect(again).toEqual(first);
    await isWhole(1);
  });

  test('INV-21 Server crashes mid-turn: the claim expires; a retry works', LIMIT, async () => {
    const { send, isWhole } = await visit();
    const start = Date.now();
    setNow(new Date(start));
    const turn = { turnId: newId(), n: 0, ...words('Hello') };
    const { minds, listening } = held(); // Never goes on, like a server that is gone.
    void send(turn, { minds });
    await listening;
    expect((await send(turn)).code).toBe('TURN_IN_PROGRESS');
    setNow(new Date(start + 60_000 - 1));
    expect((await send(turn)).code).toBe('TURN_IN_PROGRESS');
    setNow(new Date(start + 60_000));
    expect((await send(turn)).code).toBe('ok');
    await isWhole(1);
  });

  test('Device moves mid-turn: the unfinished turn cannot be saved', LIMIT, async () => {
    const { send, move, isWhole, device } = await visit();
    const { minds, listening, go } = held();
    const old = send({ n: 0, ...words('old device') }, { minds });
    await listening;
    const next = await move();
    expect((await send({ n: 0, ...words('new device') }, { device: next })).code).toBe('ok');
    go();
    expect((await old).code).toBe('TURN_LOST');
    expect((await send({ n: 1 }, { device })).code).toBe('DEVICE_MOVED');
    await isWhole(1);
  });

  test('Two tabs answer together: one claim wins; the other gets a clear error', LIMIT, async () => {
    const { send, isWhole } = await visit();
    const all = await Promise.all(
      Array.from({ length: 20 }, (_, i) => send({ n: 0, ...words(`tab ${i}`) }, { minds: standIn({ delay: 30 }) })),
    );
    const codes = all.map(({ code }) => code).sort();
    expect(codes.filter((code) => code === 'ok')).toHaveLength(1);
    expect(codes.every((code) => ['ok', 'TURN_IN_PROGRESS', 'TURN_OUT_OF_ORDER'].includes(code))).toBe(true);
    await isWhole(1);
    expect(await send({ n: 0 })).toMatchObject({ code: 'TURN_OUT_OF_ORDER', details: { n: 1 } });
  });

  test(
    'AI takes longer than the claim, and the browser has already retried: only one of the two is saved',
    LIMIT,
    async () => {
      const { send, isWhole } = await visit();
      const turn = { turnId: newId(), n: 0, ...words('slow') };
      const { minds, listening, go } = held();
      const slow = send(turn, { minds, times: { claim: 100 } });
      await listening;
      await pause(150);
      expect((await send(turn)).code).toBe('ok');
      go();
      expect((await slow).code).toBe('TURN_LOST');
      await isWhole(1);
    },
  );

  test('… and the first one is saved, if it is faster than the second', LIMIT, async () => {
    const { send, isWhole } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('slow') };
    const first = held();
    const slow = send(turn, { minds: first.minds, times: { claim: 100 } });
    await first.listening;
    await pause(150);
    first.go();
    expect((await slow).code).toBe('ok');
    expect((await send(turn)).code).toBe('ok');
    await isWhole(1);
  });

  test(
    'Two devices press "Continue here" together: one ends with the key; the other gets DEVICE_MOVED',
    LIMIT,
    async () => {
      const { send, move, isWhole } = await visit();
      const both = [await move(), await move()];
      const codes = await Promise.all(both.map(async (device) => (await send({ n: 0 }, { device })).code));
      expect(codes).toEqual(['DEVICE_MOVED', 'ok']);
      await isWhole(1);
    },
  );
});

describe('a late save is impossible', () => {
  test.for([
    ['giving up', 'abandon', false],
    ['a pause after the claim ran out', 'pause', true],
    ['finishing after the claim ran out', 'finish', true],
  ] as const)('after %s', LIMIT, async ([, step, isLate]) => {
    const { send, id, caller, device, isWhole, now } = await visit();
    const { minds, listening, go } = held();
    const late = send({ n: 0 }, { minds, times: { claim: isLate ? 50 : 60_000 } });
    await listening;
    if (isLate) await pause(80);
    else
      expect(
        toApiError(
          await createAttempts(db)
            .finish(caller, id, device)
            .catch((e) => e),
        ).code,
      ).toBe('TURN_IN_PROGRESS');
    const { status } = (await createAttempts(db)[step](caller, id, device)) as { status: string };
    go();
    expect((await late).code).toBe('TURN_LOST');
    await isWhole(0);
    expect((await now()).status).toBe(status);
  });

  test('even with the claim still there, if the visit is over or has gone on', LIMIT, async () => {
    for (const meanwhile of [{ status: 'completed' as const }, { n: 1 }]) {
      const { send, id, history } = await visit();
      const { minds, listening, go } = held();
      const late = send({ n: 0 }, { minds });
      await listening;
      await attempts().updateOne({ _id: id }, { $set: meanwhile });
      go();
      expect((await late).code).toBe('TURN_LOST');
      expect(await history()).toEqual([]);
    }
  });
});

describe('the same turn again', () => {
  test('is told from the database, and nothing is played or asked again', async () => {
    const { send, id } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('asked permission') };
    const first = await send(turn);
    for (const n of [1, 2]) await send({ n, ...words('acknowledged feeling') });
    const before = await attempts().findOne({ _id: id });
    const never = async () => {
      throw new Error('Nobody may ask an AI');
    };
    expect(await send(turn, { minds: { listen: never, reply: never } })).toEqual(first);
    expect(await attempts().findOne({ _id: id })).toEqual(before);
  });

  test('with other words it is not the same turn: TURN_OUT_OF_ORDER, whatever its number', async () => {
    const { send, isWhole } = await visit();
    const turnId = newId();
    await send({ turnId, n: 0, ...words('One') });
    for (const n of [0, 1])
      expect(await send({ turnId, n, ...words('Two') })).toMatchObject({
        code: 'TURN_OUT_OF_ORDER',
        details: { n: 1 },
      });
    await isWhole(1);
  });

  test('with a phone number in it: hidden before anybody hears, compares or saves it', async () => {
    const { send, history, isWhole } = await visit();
    const heard: string[] = [];
    const listening = standIn({ hears: { नंबर: 'asked_permission', '९८२००१२३४५': 'commanded' } });
    const minds: Minds = {
      ...listening,
      listen: (asked, signal) => {
        heard.push(asked.text);
        return listening.listen(asked, signal);
      },
    };
    const text = 'मेरा नंबर ९८२०० १२३४५ है, asha@example.org';
    const turn = { turnId: newId(), n: 0, text, heard: `${text}!`, input: 'voice' as const };
    const first = await send(turn, { minds });
    const hidden = 'मेरा नंबर ••••• है, •••••';
    expect([first.code, first.reply?.turn.text, heard]).toEqual(['ok', hidden, [hidden]]);
    const [saved] = await history();
    expect(saved).toMatchObject({ text: hidden, events: [{ event: 'asked_permission', quote: 'नंबर' }] });
    expect(JSON.stringify(saved)).not.toMatch(/९८२|asha|example/);
    // Its answer was lost, so the page sends the words as they were typed.
    expect(await send(turn, { minds })).toEqual(first);
    await isWhole(1);
  });

  test('INV-07 not for a device that is not the active one any more', async () => {
    const { send, move, device } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('One') };
    await send(turn);
    await move();
    // Only the time it moved, and nothing of the visit.
    const refused = { code: 'DEVICE_MOVED', said: [], details: { at: expect.any(String) } };
    expect(await send(turn, { device })).toEqual(refused);
    expect(await send(turn, { device: undefined })).toEqual(refused);
  });

  test('a turn that was claimed in time is saved, also if the 30 minutes run out while he thinks', LIMIT, async () => {
    const start = Date.now();
    setNow(new Date(start));
    const { send, isWhole, now } = await visit();
    setNow(new Date(start + 30 * 60_000 - 10_000));
    const { minds, listening, go } = held();
    const sent = send({ n: 0 }, { minds });
    await listening;
    setNow(new Date(start + 30 * 60_000 + 5_000));
    go();
    expect((await sent).code).toBe('ok');
    await isWhole(1);
    expect((await now()).status).toBe('active');
  });

  test('Scenario suspended mid-attempt: whoever is in the middle of it may finish', async () => {
    const { send } = await visit({}, { status: 'suspended' });
    expect((await send({ n: 0, ...words('One') })).code).toBe('ok');
    expect((await send({ n: 1, ...words('Two') })).code).toBe('ok');
  });

  test('an idle visit is paused, and says so. After resuming, the same turn goes through', async () => {
    const start = Date.now();
    setNow(new Date(start));
    const { send, caller, id, device } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('One') };
    setNow(new Date(start + 31 * 60_000));
    expect(await send(turn)).toMatchObject({ code: 'INVALID_STATE', details: { status: 'paused' } });
    await createAttempts(db).resume(caller, id, device);
    expect((await send(turn)).code).toBe('ok');
  });
});

describe('asking for a saved turn', () => {
  test('gives it, or says that it is still worked on, or that it is not there', LIMIT, async () => {
    const { send, caller, id, device, move } = await visit();
    const { saved } = createTurn({ ...database, identity, minds: standIn() });
    const ask = (turnId: string, by: Device | 'none' = device) =>
      saved(caller, id, turnId, by === 'none' ? undefined : by).catch((error) => toApiError(error).code);
    const turn = { turnId: newId(), n: 0, ...words('One') };
    expect(await ask(turn.turnId)).toBe('NOT_FOUND');
    const { minds, listening, go } = held();
    const sent = send(turn, { minds });
    await listening;
    expect(await ask(turn.turnId)).toBe('TURN_IN_PROGRESS');
    expect(await ask(newId())).toBe('NOT_FOUND');
    go();
    const { reply } = await sent;
    expect(await ask(turn.turnId)).toEqual(reply?.turn);
    expect(await ask(turn.turnId, 'none')).toBe('DEVICE_MOVED');
    await move();
    expect(await ask(turn.turnId)).toBe('DEVICE_MOVED');
  });
});

test('no transaction and no session is open while an AI works', LIMIT, async () => {
  const client = await new MongoClient(inject('mongoUri'), { monitorCommands: true }).connect();
  const open = new Set<string>();
  let sessions = 0;
  let mostOpen = 0;
  client.on('commandStarted', ({ command, commandName }) => {
    const id = JSON.stringify(command.lsid ?? '');
    if (command.startTransaction) open.add(id);
    mostOpen = Math.max(mostOpen, open.size);
    if (commandName === 'commitTransaction' || commandName === 'abortTransaction') open.delete(id);
  });
  const counting = Object.create(client, {
    withSession: {
      value: async (...asked: Parameters<typeof client.withSession>) => {
        sessions++;
        return client.withSession(...asked).finally(() => {
          sessions--;
        });
      },
    },
  });
  const seen: number[][] = [];
  const look = async () => {
    await pause(30);
    seen.push([open.size, sessions]);
  };
  const minds: Minds = {
    async listen() {
      await look();
      return [];
    },
    async reply() {
      await look();
      return 'Hmm.';
    },
  };
  const { send } = await visit();
  const on = { client: counting, db: client.db(db.databaseName) };
  expect((await send({ n: 0 }, { minds, on })).code).toBe('ok');
  expect(seen).toEqual([
    [0, 0],
    [0, 0],
  ]);
  expect(mostOpen).toBe(1); // The counting works: saving does open one.
  await client.close();
});

describe('a database that falls silent while a turn is saved', () => {
  const SHORT = 400;
  /** A database that shuts the door just before the first turn is written, or just after, before the commit. */
  function shutting(real: Db, when: 'before the write' | 'before the commit', shut: () => void): Db {
    let isFirst = true;
    const collection = (name: string) => {
      const inner = real.collection<{ _id: string }>(name);
      if (name !== 'turns') return inner;
      return Object.assign(Object.create(inner), {
        findOneAndUpdate: async (...asked: Parameters<typeof inner.findOneAndUpdate>) => {
          const mine = isFirst;
          isFirst = false;
          if (mine && when === 'before the write') shut();
          const result = await inner.findOneAndUpdate(...asked);
          if (mine && when === 'before the commit') shut();
          return result;
        },
      });
    };
    return Object.assign(Object.create(real), { collection });
  }

  test.for(
    (['before the write', 'before the commit'] as const).flatMap((when) =>
      [true, false].flatMap((hearing) => [false, true].map((between) => [when, hearing, between] as const)),
    ),
  )('%s, heard later: %s, another turn sent in between: %s', LIMIT, async ([when, hearing, between]) => {
    const door = await silentDatabase();
    const client = connectTo(door.uri, SHORT);
    const direct = connectTo(inject('mongoUri'));
    const ids: ServerSessionId[] = [];
    const watched = Object.create(client, {
      withSession: {
        value: (work: (session: ClientSession) => Promise<unknown>) =>
          client.withSession(async (session) => {
            if (session.id) ids.push(session.id);
            return work(session);
          }),
      },
    });
    const start = Date.now();
    setNow(new Date(start));
    const { send, history, isWhole } = await visit();
    const turn = { turnId: newId(), n: 0, ...words('asked permission') };
    const on = { client: watched, db: shutting(client.db(db.databaseName), when, door.shut) };
    const { code, said } = await send(turn, { on });
    expect([code, said.map(({ event }) => event)]).toEqual(['DB_UNAVAILABLE', ['accepted', 'cue']]);
    door.open({ hearing });
    await pause(100);
    // MongoDB lets go of what it holds after 60 to 90 seconds. By then the claim has run out too.
    await direct.db('admin').command({ killSessions: ids });
    setNow(new Date(start + 90_000));

    if (between) {
      const other = await send({ n: 0, ...words('Somebody pressed again') });
      expect(['ok', 'TURN_OUT_OF_ORDER']).toContain(other.code);
      const all = await history();
      expect(all).toHaveLength(1);
      const again = await send(turn);
      // Either it was saved after all, and is told again, or the other one has its place.
      expect(again.code).toBe(all[0]?.turnId === turn.turnId ? 'ok' : 'TURN_OUT_OF_ORDER');
    } else {
      const again = await send(turn);
      expect(again.code).toBe('ok');
      expect(await send(turn)).toEqual(again);
    }
    await isWhole(1);
    await client.close();
    await direct.close();
    await door.close();
  });
});
