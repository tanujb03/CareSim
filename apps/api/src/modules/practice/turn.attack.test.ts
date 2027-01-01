import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ENGINE_VERSION, recompute } from '@caresim/engine';
import { type MongoClient, UUID } from 'mongodb';
import { afterAll, afterEach, describe, expect, inject, test } from 'vitest';
import { setNow } from '../../clock.ts';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { connectTo, PATIENCE_AT_START } from '../../data/connect.ts';
import { migrate } from '../../data/migrations.ts';
import type { Device } from '../../http/device.ts';
import { toApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { keyed } from '../../keyed.ts';
import type { CrashAfter, CrashOrder } from '../../test/crash.ts';
import { attemptOf, BATH, DEVICE, saveVersion } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { createAttempts } from './attempts.ts';
import { standIn } from './minds.ts';
import { createMove } from './move.ts';
import type { PracticeParts } from './service.ts';
import { createTurn, TURN_TIMES, type TurnReply } from './turn.ts';

// Tries to break the history of a visit (INV-05, INV-06, INV-08), with the real database, several connections, servers
// that are ended by force, and chance. A test here that fails sometimes is a real fault.

const database = await testDatabase();
const { db } = database;
await migrate(db);
const LIMIT = { timeout: 120_000 };
const uri = inject('mongoUri');
/** As many servers as this, each with connections of its own. */
const clients = await Promise.all(Array.from({ length: 4 }, () => connectTo(uri, PATIENCE_AT_START).connect()));
afterEach(() => setNow());
afterAll(async () => {
  for (const client of clients) await client.close();
  await database.close();
});

/** Who somebody is was proved elsewhere (move.test.ts). Here it is only about the history. */
const identity = {
  proveSecret: async () => undefined,
  attemptKey: (id: string, no: number, chance: string) => keyed('for-tests', id, String(no), chance),
} as unknown as PracticeParts['identity'];
const attempts = () => db.collection<AttemptDoc>('attempts');
const historyOf = (id: string) => db.collection<TurnDoc>('turns').find({ attemptId: id }).sort({ n: 1 }).toArray();
const words = (text: string) => ({ text, input: 'text' as const });
const pause = (ms: number) => new Promise<void>((later) => setTimeout(later, ms));

async function visit() {
  const centreId = newId();
  const caller: Session = { userId: newId(), centreId, roles: ['trainee'] };
  const doc = attemptOf(await saveVersion(db, centreId), { centreId, traineeId: caller.userId, openKey: newId() });
  await attempts().insertOne(doc);
  return { id: doc._id, caller };
}

type Turn = { turnId: string; n: number; text: string; input: 'text' };
/** Sends a turn to one of the servers. */
async function send(
  { id, caller }: { id: string; caller: Session },
  turn: Turn,
  {
    by = 0,
    device = DEVICE,
    delay = 0,
    claim = TURN_TIMES.claim,
  }: { by?: number; device?: Device; delay?: number; claim?: number } = {},
): Promise<{ code: string; reply?: TurnReply }> {
  const client = clients[by % clients.length] as MongoClient;
  const parts = { client, db: client.db(db.databaseName), identity, minds: standIn({ delay }) };
  let reply: TurnReply | undefined;
  const to = {
    accepted: () => undefined,
    cue: () => undefined,
    reply: (said: TurnReply) => {
      reply = said;
    },
  };
  try {
    await createTurn(parts, { ...TURN_TIMES, claim }).take(caller, id, device, turn, to);
    return { code: 'ok', ...(reply ? { reply } : {}) };
  } catch (error) {
    const { code } = toApiError(error);
    // Anything but a refusal that the route may give is a fault of ours.
    if (code === 'INTERNAL') throw error;
    // Told, and then not saved: that would be the worst of all (INV-08).
    return { code, ...(reply ? { reply } : {}) };
  }
}

/** "Bring it here" on a new device. Gives the device and the turn it goes on from, or why it was refused. */
async function bring({ id, caller }: { id: string; caller: Session }, by: number) {
  const client = clients[by % clients.length] as MongoClient;
  const move = createMove({ client, db: client.db(db.databaseName), identity });
  const signIn = { id: newId(), antiForgery: '', language: 'en' as const };
  const audit = { record: async () => undefined, nothingChanged: () => undefined };
  try {
    const { deviceKey, deviceNo, n } = await move(caller, signIn, id, { secret: '', reason: 'battery' }, audit);
    return { device: { key: deviceKey, no: deviceNo }, n };
  } catch (error) {
    const { code } = toApiError(error);
    // Another device was faster, or the visit came to its ending.
    if (code !== 'DEVICE_MOVED' && code !== 'INVALID_STATE') throw error;
    return code;
  }
}

/** What is wrong with the history of a visit: a gap, a double, a fork, or a turn that does not follow from the last. */
async function faultsOf(id: string): Promise<string[]> {
  const [doc, turns] = [(await attempts().findOne({ _id: id })) as AttemptDoc, await historyOf(id)];
  const spoken = turns.filter(({ text }) => text !== undefined).length;
  return [
    ...(turns.every(({ n }, i) => n === i + 1) ? [] : [`numbers ${turns.map(({ n }) => n)}`]),
    ...(new Set(turns.map(({ turnId }) => turnId)).size === turns.length ? [] : ['the same turn twice']),
    ...(doc.n === turns.length ? [] : [`the attempt says ${doc.n}, and there are ${turns.length}`]),
    ...(doc.spokenTurns === spoken && doc.garland.length === turns.length ? [] : ['counted wrongly']),
    ...(turns.length === 0 || JSON.stringify(doc.state) === JSON.stringify(turns.at(-1)?.state)
      ? []
      : ['another state']),
    // Each turn was played on the state that the one before left behind, so nothing was forked.
    ...recompute(BATH, turns).map(({ n }) => `turn ${n} does not follow`),
    ...(turns.every(({ engine }) => engine === ENGINE_VERSION) ? [] : ['another engine']),
  ];
}

test('20 requests at once, to 4 servers: the same turn, then different ones', LIMIT, async () => {
  for (let round = 0; round < 5; round++) {
    const one = await visit();
    const same: Turn = { turnId: newId(), n: 0, ...words('asked permission') };
    const first = await Promise.all(Array.from({ length: 20 }, (_, by) => send(one, same, { by, delay: 5 })));
    expect(first.filter(({ code }) => code === 'ok').length).toBeGreaterThan(0);
    const replies = first.flatMap(({ reply }) => (reply ? [JSON.stringify(reply)] : []));
    expect(new Set(replies).size).toBe(1);
    const others = await Promise.all(
      Array.from({ length: 20 }, (_, by) =>
        send(one, { turnId: newId(), n: 1, ...words(`tab ${by}`) }, { by, delay: 5 }),
      ),
    );
    expect(others.filter(({ code }) => code === 'ok')).toHaveLength(1);
    expect(await historyOf(one.id)).toHaveLength(2);
    expect(await faultsOf(one.id)).toEqual([]);
  }
});

describe('INV-06 a server that is ended by force', () => {
  const CRASH = fileURLToPath(new URL('../../test/crash.ts', import.meta.url));
  /** Runs until it dies. Gives what it said: the ID of the session it had open, if it got that far. */
  const crash = (order: CrashOrder) =>
    new Promise<{ code: unknown; signal: unknown; session: string }>((resolve) => {
      execFile(process.execPath, [CRASH, JSON.stringify(order)], { timeout: 60_000 }, (error, said) =>
        resolve({ code: error?.code, signal: error?.signal, session: said }),
      );
    });

  test.for([1, 2, 3, 4, 5, 6, 7.5, 7, 8] as const satisfies readonly CrashAfter[])(
    'after step %s: the same turn sent again is there once, and the visit goes on',
    LIMIT,
    async (after) => {
      const one = await visit();
      const turn: Turn = { turnId: newId(), n: 0, ...words('asked permission') };
      // Step 3 only comes when the turn cannot be taken: here, because it was saved before.
      if (after === 3) expect((await send(one, turn)).code).toBe('ok');
      const { code, signal, session } = await crash({ uri, db: db.databaseName, ...one, device: DEVICE, turn, after });
      // By force, and not because something else went wrong. Windows gives no signal, only another code than ours.
      expect(code).not.toBe(3);
      expect(code !== undefined || signal !== undefined).toBe(true);
      const isSaved = after === 3 || after === 7 || after === 8;
      expect(await historyOf(one.id)).toHaveLength(isSaved ? 1 : 0);

      if (after === 6 || after === 7.5) {
        // It died inside the transaction: the attempt is changed there already, and the turn perhaps too.
        // MongoDB holds what a cut-off transaction touched for 60 to 90 seconds, 78 measured. A test need not wait for that.
        expect(session).toMatch(/^[0-9a-f]{32}$/);
        await db.admin().command({ killSessions: [{ id: new UUID(session) }] });
      }
      const again = await send(one, turn);
      const hasClaim = after === 2 || after === 4 || after === 5 || after === 6 || after === 7.5;
      expect(again.code).toBe(hasClaim ? 'TURN_IN_PROGRESS' : 'ok');
      setNow(new Date(Date.now() + TURN_TIMES.claim));
      const last = await send(one, turn);
      expect(last.code).toBe('ok');
      expect((await send(one, { turnId: newId(), n: 1, ...words('gave time') })).code).toBe('ok');
      expect((await send(one, turn)).reply).toEqual(last.reply);
      expect(await historyOf(one.id)).toHaveLength(2);
      expect(await faultsOf(one.id)).toEqual([]);
    },
  );
});

test('INV-05 INV-06 INV-07 INV-08 60 visits with everything at once: no gap, no double, no fork', LIMIT, async () => {
  const seed = Number(process.env.ATTACK_SEED ?? Date.now() % 1_000_000);
  // The same dice for the same seed. What the database does with it still differs each time.
  let dice = seed + 1;
  const chance = (sides: number) => {
    dice = (dice * 48_271) % 2_147_483_647;
    return dice % sides;
  };
  const SAYS = ['asked permission', 'acknowledged feeling', 'rushed', 'gave time', 'Hello', 'explained step'];
  const codes: Record<string, number> = {};
  const count = (code: string) => {
    codes[code] = (codes[code] ?? 0) + 1;
  };
  let saved = 0;

  const play = async () => {
    const one = await visit();
    let device: Device = DEVICE;
    const steps = createAttempts(db);
    const told = new Map<string, string>();
    const hints = new Map<string, string>();
    const sent: Promise<void>[] = [];
    const past: Turn[] = [];
    /** From which turn on each device was the active one. */
    const moves: { no: number; n: number }[] = [];
    /** The newest device that ever sent this turn. */
    const sentBy = new Map<string, number>();
    for (let i = 0; i < 16; i++) {
      await pause(chance(12));
      const what = chance(100);
      if (what < 12) {
        // "Continue here" on another device (S3-03).
        const from = device.no;
        let isOver = false;
        // Often two of them press it together, through different servers.
        const asked = Array.from({ length: 1 + chance(2) }, () => bring(one, chance(4)));
        for (const moved of await Promise.all(asked)) {
          if (typeof moved === 'string') {
            count(`move: ${moved}`);
            isOver ||= moved === 'INVALID_STATE';
            continue;
          }
          count('moved');
          moves.push({ no: moved.device.no, n: moved.n });
          if (moved.device.no > device.no) device = moved.device;
        }
        // While a visit goes on, one of them has it.
        if (!isOver) expect(device.no).toBeGreaterThan(from);
      } else if (what < 20) {
        await steps.pause(one.caller, one.id, device).then(
          () => steps.resume(one.caller, one.id, device),
          (error) => count(toApiError(error).code),
        );
      } else {
        const { n } = (await attempts().findOne({ _id: one.id })) as AttemptDoc;
        const old = past[chance(Math.max(1, past.length))];
        const turn = what < 40 && old ? old : { turnId: newId(), n, ...words(SAYS[chance(SAYS.length)] ?? '') };
        past.push(turn);
        sentBy.set(turn.turnId, Math.max(device.no, sentBy.get(turn.turnId) ?? 0));
        // Some come twice, and some work longer than their claim lasts.
        for (let copy = 0; copy < (chance(4) === 0 ? 3 : 1); copy++) {
          const how = { by: chance(4), device, delay: chance(20), claim: chance(3) === 0 ? 15 : 2000 };
          sent.push(
            send(one, turn, how).then(({ code, reply }) => {
              count(code);
              if (!reply) return;
              // Whoever hears of a turn always hears the same. Only the hint is of this moment: when the visit has ended
              // meanwhile, there is nothing left to do, and none is given.
              const { hint, ...turnTold } = reply.turn;
              const said = JSON.stringify({ ...reply, turn: turnTold });
              if (hint !== undefined) expect(hints.get(turn.turnId) ?? hint).toBe(hint);
              if (hint !== undefined) hints.set(turn.turnId, hint);
              expect(told.get(turn.turnId) ?? said).toBe(said);
              told.set(turn.turnId, said);
            }),
          );
        }
      }
    }
    await Promise.all(sent);
    const turns = await historyOf(one.id);
    saved += turns.length;
    // INV-08: nothing was ever told that is not saved.
    const known = new Set(turns.map(({ turnId }) => turnId));
    const unsaved = [...told.keys()].filter((turnId) => !known.has(turnId));
    // INV-07: once another device has taken over, nothing that only the old one sent is saved any more.
    const late = turns.filter(({ n, turnId }) =>
      moves.some((move) => n > move.n && (sentBy.get(turnId) ?? 0) < move.no),
    );
    return [
      ...(await faultsOf(one.id)),
      ...unsaved.map((turnId) => `told, but not saved: ${turnId}`),
      ...late.map(({ n }) => `turn ${n} came from a device that was not the active one any more`),
    ];
  };

  const faults: string[] = [];
  for (let round = 0; round < 6; round++) faults.push(...(await Promise.all(Array.from({ length: 10 }, play))).flat());
  expect(faults, `seed ${seed}`).toEqual([]);
  // It was a real attack: turns were saved, lost, doubled and refused.
  expect(saved).toBeGreaterThan(50);
  for (const code of [
    'ok',
    'TURN_IN_PROGRESS',
    'TURN_OUT_OF_ORDER',
    'TURN_LOST',
    'DEVICE_MOVED',
    'moved',
    'move: DEVICE_MOVED',
  ])
    expect(codes[code] ?? 0, `${code}, ${JSON.stringify(codes)}`).toBeGreaterThan(0);
  if (process.env.ATTACK_SAYS) console.log(`ATTACK ${JSON.stringify({ seed, saved, codes })}`);
});
