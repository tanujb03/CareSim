import { masked, type TurnInput } from '@caresim/contracts';
import {
  ENGINE_VERSION,
  findEmergency,
  findNamed,
  groupOf,
  keepProven,
  MOST_TURNS,
  playTurn,
  type State,
  type TurnEvent,
  type TurnResult,
} from '@caresim/engine';
import type { ClientSession, Filter } from 'mongodb';
import { now } from '../../clock.ts';
import type { AttemptDoc, TurnDoc, VersionDoc } from '../../data/collections.ts';
import { createMessages } from '../../data/messages.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsSavedAsActive, attemptsThatAre } from '../../data/time.ts';
import type { Device } from '../../http/device.ts';
import { ApiError, toApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { newToken } from '../../keyed.ts';
import { CLOSING, deviceMoved, isActiveDevice, isClaimed, isOpen, notClaimed } from './attempts.ts';
import { createHints } from './hint.ts';
import { type Minds, type Moment, NoCallLeft } from './minds.ts';
import { neutralFor } from './neutral.ts';
import { speakerOf } from './patient.ts';
import type { PracticeParts } from './service.ts';
import { ABUSE, abusiveIn, EMERGENCY, isTrainerTold, stopMessage, stopOf } from './stop.ts';
import { cueOf, endedAs, fallbackLines, liveTurn, openingOf } from './view.ts';

// Saving a turn safely: design, section 9.1. The eight steps below are its eight steps, in the same order. An AI call
// takes seconds, and a database transaction must not stay open that long. So a turn is claimed, worked on, then saved.

const SECOND = 1000;
/** "Sets a claim with a random token, valid for 60 seconds." */
const CLAIM = 60 * SECOND;
/** "All AI work in a turn has 45 seconds in total, less than the claim." */
const AI_WORK = 45 * SECOND;
/** Of it, what the Listener has to leave for the reply. It may need all its tries, and he has still to answer. */
const FOR_REPLY = 12 * SECOND;
/** "Limited to one change every 3 seconds" (SDD 9.4), for movements sent without words. */
const BETWEEN_MOVES = 3 * SECOND;
const NAMING = 'named_hidden_fact';
/** Each time, somebody else was faster or has just finished. More than this cannot happen by chance. */
const MOST_TRIES = 5;

export type TurnTimes = { readonly claim: number; readonly ai: number; readonly reply: number };
export const TURN_TIMES: TurnTimes = { claim: CLAIM, ai: AI_WORK, reply: FOR_REPLY };

type Cue = ReturnType<typeof cueOf>;
export type TurnReply = {
  readonly turn: ReturnType<typeof liveTurn>;
  readonly ended: NonNullable<ReturnType<typeof endedAs>> | null;
  readonly closed: boolean;
  readonly safetyStop?: Awaited<ReturnType<typeof stopMessage>>;
};
/** What the browser hears while the turn is worked on (API 5.1). `routes` makes a stream of it. */
export type TurnListener = {
  accepted(turnId: string): void;
  cue(cue: Cue): void;
  reply(reply: TurnReply): void;
};

/** An attempt with a claim of ours on it. */
type Claimed = AttemptDoc & { readonly claim: NonNullable<AttemptDoc['claim']> };
type Played = Extract<TurnResult, { ok: true }>;

export function createTurn({ client, db, minds }: PracticeParts & { readonly minds: Minds }, times = TURN_TIMES) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const turns = scoped(db, 'turns');
  const versions = scoped(db, 'scenarioVersions');
  const photos = scoped(db, 'photos');
  const memberships = scoped(db, 'memberships');
  const centres = scoped(db, 'centres');
  const batches = scoped(db, 'batches');
  const messages = createMessages(db);
  const hintFor = createHints(db);

  /** The same words and movements. An ID that comes back with others is not the same turn. */
  const isSame = (turn: TurnDoc, asked: TurnInput) =>
    // What was said in an emergency is not there to compare. The ID alone says that it is the same turn.
    turn.stop === 'emergency' || JSON.stringify(givenIn(turn)) === JSON.stringify(givenIn(asked));

  /** Step 1: "Check the session, permission and mode." The router has checked the first two. */
  async function check(caller: Session, id: string, device: Device | undefined): Promise<AttemptDoc> {
    const doc = await attempts.get(scopes.self(caller), id);
    if (!isActiveDevice(doc, device)) throw deviceMoved(doc);
    if (doc.needsPhoto && isOpen(doc) && (await photos.count(await scopes.attempt(caller, id))) === 0)
      throw new ApiError('PHOTO_NEEDED');
    return doc;
  }

  /**
   * Step 2: "Claim in one atomic update. Succeeds only if the attempt is active, the device key matches, the turn number
   * is the expected one and no unexpired claim exists." `attemptsThatAre` also looks at the time of the last turn.
   */
  async function claim(caller: Session, { _id, device }: AttemptDoc, asked: TurnInput): Promise<Claimed | undefined> {
    const ask: Filter<AttemptDoc> = {
      $and: [
        attemptsThatAre('active'),
        { 'device.no': device.no, 'device.hash': device.hash, n: asked.n },
        notClaimed(),
        ...(asked.text === undefined ? [hasStoodStill()] : []),
      ],
    };
    const until = new Date(now().getTime() + times.claim);
    const mine = { token: newToken(), turnId: asked.turnId, until, device: device.no };
    const doc = await attempts.noteIf(scopes.self(caller), _id, ask, { claim: mine });
    return doc && { ...doc, claim: mine };
  }

  const savedTurn = async (caller: Session, id: string, turnId: string): Promise<TurnDoc | undefined> =>
    turns.find(await scopes.attempt(caller, id), { attemptId: id, turnId });

  /**
   * Step 3: "Work out why." Gives the saved turn if it is this one, and otherwise throws the reason. Nothing: whatever
   * was in the way is gone, so it is worth another try. The device comes first, although the design names it later:
   * the old device may not read what was said meanwhile (INV-07).
   */
  async function whyNot(
    caller: Session,
    id: string,
    device: Device | undefined,
    asked: TurnInput,
  ): Promise<TurnDoc | undefined> {
    const doc = await attempts.get(scopes.self(caller), id);
    if (!isActiveDevice(doc, device)) throw deviceMoved(doc);
    const saved = await savedTurn(caller, id, asked.turnId);
    if (saved && isSame(saved, asked)) return saved;
    // Whatever number it came with: this turn has its place already, with other words.
    if (saved) throw new ApiError('TURN_OUT_OF_ORDER', { details: { n: doc.n } });
    if (doc.status !== 'active') throw new ApiError('INVALID_STATE', { details: { status: doc.status } });
    if (doc.n !== asked.n) throw new ApiError('TURN_OUT_OF_ORDER', { details: { n: doc.n } });
    if (isClaimed(doc)) throw new ApiError('TURN_IN_PROGRESS');
    const wait = (doc.lastMovedAt?.getTime() ?? 0) + BETWEEN_MOVES - now().getTime();
    if (asked.text === undefined && wait > 0)
      throw new ApiError('RATE_LIMITED', { retryAfter: Math.ceil(wait / SECOND) });
    return undefined;
  }

  /** The claim is given back, so that the same turn can be sent again at once. If that fails, it runs out by itself. */
  async function release(caller: Session, { _id, claim: { token } }: Claimed): Promise<void> {
    await attempts
      .noteIf(scopes.self(caller), _id, { 'claim.token': token }, {}, { without: ['claim'] })
      .catch(() => undefined);
  }

  /** What an AI needs to know of the visit so far, and which names it may not read (SDD 18). */
  async function momentOf(caller: Session, { content }: VersionDoc, doc: Claimed): Promise<Moment> {
    const scope = scopes.centre(caller);
    const [saved, people, centre] = await Promise.all([
      turns.list(await scopes.attempt(caller, doc._id), { attemptId: doc._id }),
      memberships.list(scope, { $or: [{ userId: doc.traineeId }, { roles: { $in: ['trainer', 'manager'] } }] }),
      centres.find(scope, { _id: doc.centreId }),
    ]);
    const first = speakerOf(content, []);
    const lines = [
      { by: first, text: openingOf(content, doc.language) },
      ...saved
        .toSorted((a, b) => a.n - b.n)
        .flatMap(({ text, reply }) => [
          ...(text === undefined ? [] : [{ text }]),
          ...(reply ? [{ by: reply.by ?? first, text: reply.text }] : []),
        ]),
    ];
    const neutral = neutralFor({
      ...{ names: people.map(({ name }) => name), whole: people.map(({ login }) => login), centre: centre?.name },
      ...{ content, told: doc.state.facts },
    });
    return { content, before: doc.state, lines, neutral };
  }

  /**
   * Our own code finds the naming of a secret, and only while he still keeps it (SDD 6). A trainee who has the name of
   * somebody in it, and only says who they are, has guessed nothing.
   */
  async function namedIn(
    content: VersionDoc['content'],
    { state, language }: Claimed,
    text: string,
    moment: () => Promise<Moment>,
  ): Promise<TurnEvent[]> {
    if (!content.events.some(({ id }) => id === NAMING)) return [];
    const found = findNamed(content, text, language).filter(({ fact }) => !state.facts.includes(fact));
    if (found.length === 0) return [];
    const without = findNamed(content, (await moment()).neutral.hide(text), language);
    return found
      .filter(({ fact }) => without.some((one) => one.fact === fact))
      .map(({ fact, at }) => ({ event: NAMING, from: 'system', fact, at }));
  }

  /** Step 4: "Listener, quote check, rules engine." */
  async function play(
    { content }: VersionDoc,
    doc: Claimed,
    asked: TurnInput,
    moment: () => Promise<Moment>,
    signal: AbortSignal,
  ): Promise<Played> {
    const { text, body = [] } = asked;
    // Before anything else, and without any AI: whoever is in danger must not wait for one.
    if (text !== undefined && findEmergency(text) !== undefined) return emergency(content, doc.state);
    const moved: TurnEvent[] = body.map(({ event, source }) => ({ event, from: 'body', source }));
    const events = [...content.events.map(({ id }) => id), EMERGENCY, ABUSE];
    const listening = { text: text ?? '', language: doc.language, events, moment };
    const heard =
      text === undefined
        ? []
        : await inTime(minds.listen(listening, signal), signal).catch((error) => {
            throw new ApiError('AI_BUSY', error instanceof NoCallLeft ? { details: { usedUp: true } } : {});
          });
    const proven = keepProven(listening.text, heard);
    if (proven.some((one) => one.event === EMERGENCY && one.from === 'words' && one.certainty === 'clear'))
      return emergency(content, doc.state);
    const named = await namedIn(content, doc, listening.text, moment);
    // Only here do an AI's words become events, and only with their proof (INV-03).
    const result = playTurn(content, doc.state, [...moved, ...proven, ...named]);
    return settled(result);
  }
  /** Nothing else of the turn counts, and no quote is kept. */
  const emergency = (content: VersionDoc['content'], state: State): Played =>
    settled(playTurn(content, state, [{ event: EMERGENCY, from: 'system' }]));

  /** Only read if this turn has abuse in it. */
  const abusiveBefore = async (caller: Session, { _id }: Claimed, { events }: Played): Promise<number> =>
    events.some(({ event }) => event === ABUSE)
      ? abusiveIn(await turns.list(await scopes.attempt(caller, _id), { attemptId: _id }))
      : 0;

  /** Step 6: "Patient, reply check." If it fails, a prepared line of this moment, another one each turn. */
  async function answer(
    { content }: VersionDoc,
    { language, n }: Claimed,
    text: string,
    { state, events, ran }: Played,
    closing: boolean,
    moment: () => Promise<Moment>,
    signal: AbortSignal,
  ): Promise<NonNullable<TurnDoc['reply']>> {
    const seen = events.flatMap(({ event, applied }) => (applied ? [event] : []));
    const speaker = speakerOf(
      content,
      ran.map(({ rule }) => rule),
    );
    const by = (id: string) => (content.characters.length > 1 ? { by: id } : {});
    try {
      const said = minds.reply({ language, text, state, speaker, events: seen, closing, moment }, signal);
      return { text: await inTime(said, signal), language, prepared: false, ...by(speaker) };
    } catch {
      const lines = fallbackLines(content, state, language);
      // The prepared lines are those of the first person in the scene.
      return { text: lines[n % lines.length] ?? '', language, prepared: true, ...by(speakerOf(content, [])) };
    }
  }

  /**
   * Step 7: "Save in a transaction: add the turn, update the attempt. Succeeds only if the claim token still matches."
   * Another device, giving up and a pause take the claim away, so nothing unfinished is saved after them. A tab that
   * was closed and opened again leaves it: closing it is no way to undo what went badly.
   */
  async function save(caller: Session, doc: Claimed, turn: NewTurn, endedAs: AttemptDoc['endedAs']): Promise<TurnDoc> {
    const time = now();
    const scope = await scopes.attempt(caller, doc._id);
    return together(client, async (session) => {
      const n = doc.n + 1;
      const saved = await attempts.noteIf(
        scopes.self(caller),
        doc._id,
        { $and: [attemptsSavedAsActive(), { 'claim.token': doc.claim.token, n: doc.n }] },
        {
          ...{ n, state: turn.state, garland: [...doc.garland, turn.flower], lastTurnAt: time, updatedAt: time },
          ...(turn.text === undefined ? {} : { spokenTurns: doc.spokenTurns + 1 }),
          ...(turn.body === undefined ? {} : { lastMovedAt: time }),
          ...(turn.closes ? { status: turn.stop ? ('stopped' as const) : ('completed' as const) } : {}),
          ...(endedAs ? { endedAs } : {}),
        },
        { session, without: turn.closes ? CLOSING : ['claim'] },
      );
      if (!saved) throw new ApiError('TURN_LOST');
      const given = { _id: newId(), attemptId: doc._id, turnId: doc.claim.turnId, n };
      const { doc: added } = await turns.create(scope, given, { ...turn, at: time }, { session });
      if (isTrainerTold(doc.kind, turn.stop)) await tellTrainers(caller, doc, session);
      return added;
    }).catch((error: { code?: unknown }) => {
      // The same ID was saved meanwhile, sent with another number. The database allows it once (SDD 16.2).
      throw error.code === 11000 ? new ApiError('TURN_LOST') : error;
    });
  }

  /** That the visit stopped, and no word of why (SDD 18). In the same transaction, so nobody hears of it twice. */
  async function tellTrainers(caller: Session, doc: AttemptDoc, session: ClientSession): Promise<void> {
    const [batch, trainee] = await Promise.all([
      batches.find(await scopes.batch(caller), { _id: doc.batchId ?? '' }, { session }),
      memberships.find(scopes.centre(caller), { userId: doc.traineeId }, { session }),
    ]);
    const values = { name: trainee?.name ?? '', title: doc.title.en ?? '' };
    const link = `/assignments/${doc.assignmentId ?? ''}`;
    await messages.send(caller, batch?.trainerIds ?? [], { kind: 'visit_stopped', values, link }, { session });
  }

  /** A saved turn as the page shows it, with the hint that follows it. After the last turn there is nothing left to do. */
  async function toldTo(caller: Session, content: VersionDoc['content'], doc: AttemptDoc, turn: TurnDoc) {
    const shown = liveTurn(turn, content, doc.language);
    if (turn.closes) return shown;
    const all = await turns.list(await scopes.attempt(caller, doc._id), { attemptId: doc._id });
    const soFar = all.filter(({ n }) => n <= turn.n);
    const hint = await hintFor(caller, doc, content, soFar);
    return { ...shown, ...(hint === undefined ? {} : { hint }) };
  }

  /** Step 8: "Send the reply." Only what is saved is ever sent (INV-08), so this takes a saved turn and nothing else. */
  async function send(
    caller: Session,
    { content }: VersionDoc,
    doc: AttemptDoc,
    turn: TurnDoc,
    to: TurnListener,
  ): Promise<void> {
    to.reply({
      turn: await toldTo(caller, content, doc, turn),
      ended: endedAs(content, turn.state) ?? null,
      closed: turn.closes,
      ...(turn.stop ? { safetyStop: await stopMessage(doc, turn.stop) } : {}),
    });
  }

  return {
    async take(
      caller: Session,
      id: string,
      device: Device | undefined,
      sent: TurnInput,
      to: TurnListener,
    ): Promise<void> {
      // Before anything compares, listens or saves: nothing below ever sees what was hidden (SDD 18).
      const asked = maskedTurn(sent);
      const before = await check(caller, id, device); // 1
      const version = await versions.get(scopes.centre(caller), before.versionId);
      const again = (saved: TurnDoc) => {
        to.accepted(saved.turnId);
        to.cue(cueOf(version.content, saved.state, before.language));
        return send(caller, version, before, saved, to);
      };
      if (await savedTurn(caller, id, asked.turnId)) {
        const saved = await whyNot(caller, id, device, asked);
        if (saved) return again(saved);
      }
      let doc: Claimed | undefined;
      for (let tries = 0; !doc; tries++) {
        if (tries === MOST_TRIES) throw new ApiError('TURN_IN_PROGRESS');
        doc = await claim(caller, before, asked); // 2
        const saved = doc ? undefined : await whyNot(caller, id, device, asked); // 3
        if (saved) return again(saved);
      }
      to.accepted(asked.turnId);
      const signal = AbortSignal.timeout(times.ai);
      const listening = AbortSignal.timeout(times.ai > times.reply ? times.ai - times.reply : times.ai / 2);
      const claimed = doc;
      let read: Promise<Moment> | undefined;
      const moment = () => {
        read ??= momentOf(caller, version, claimed);
        return read;
      };
      let turn: TurnDoc;
      try {
        const played = await play(version, doc, asked, moment, listening); // 4
        const { state } = played;
        const cue = cueOf(version.content, state, doc.language);
        to.cue(cue); // 5
        const isLast = asked.text !== undefined && doc.spokenTurns + 1 >= MOST_TURNS;
        const stop = stopOf(played.events, await abusiveBefore(caller, claimed, played));
        const ends = state.ending !== undefined || isLast || stop !== undefined;
        const { text } = asked;
        const reply =
          text === undefined || stop ? undefined : await answer(version, doc, text, played, ends, moment, signal); // 6
        const found = {
          ...{ events: played.events, ran: played.ran.map(({ rule, event }) => ({ rule, event })), state },
          ...{ engine: ENGINE_VERSION, flower: flowerOf(version, doc.state, played), cue: cue.cue, closes: ends },
          ...(stop ? { stop } : {}),
        };
        turn = await save(
          caller,
          doc,
          { ...(stop === 'emergency' ? {} : givenIn(asked)), ...found, ...(reply ? { reply } : {}) },
          stop ? undefined : endedAs(version.content, state),
        ); // 7
      } catch (error) {
        const freed = release(caller, doc);
        // While the database is away, nobody waits for this too.
        if (toApiError(error).code !== 'DB_UNAVAILABLE') await freed;
        throw error;
      }
      await send(caller, version, doc, turn, to); // 8
    },

    /** For a page whose stream broke off (API 9.2). "Not found" means: send the same turn again. */
    async saved(caller: Session, id: string, turnId: string, device: Device | undefined) {
      const doc = await attempts.get(scopes.self(caller), id);
      if (!isActiveDevice(doc, device)) throw deviceMoved(doc);
      const turn = await savedTurn(caller, id, turnId);
      if (!turn) throw new ApiError(isClaimed(doc) && doc.claim?.turnId === turnId ? 'TURN_IN_PROGRESS' : 'NOT_FOUND');
      return toldTo(caller, (await versions.get(scopes.centre(caller), doc.versionId)).content, doc, turn);
    },
  };
}
function settled(result: TurnResult): Played {
  if (!result.ok) throw new Error(`The rules do not settle: ${result.fault.rules.join(', ')}`);
  return result;
}

/** Long enough since the last movement. */
const hasStoodStill = (): Filter<AttemptDoc> => ({
  $or: [{ lastMovedAt: { $exists: false } }, { lastMovedAt: { $lte: new Date(now().getTime() - BETWEEN_MOVES) } }],
});

/** The same turn without phone numbers, card numbers and email addresses. */
const maskedTurn = (sent: TurnInput): TurnInput => ({
  ...sent,
  ...(sent.text === undefined ? {} : { text: masked(sent.text) }),
  ...(sent.heard === undefined ? {} : { heard: masked(sent.heard) }),
});

/** What the trainee gave, without what is missing. */
function givenIn({ text, heard, input, body, voice }: TurnInput | TurnDoc) {
  return {
    ...(text === undefined ? {} : { text }),
    ...(heard === undefined ? {} : { heard }),
    ...(input === undefined ? {} : { input }),
    ...(body === undefined ? {} : { body }),
    ...(voice === undefined ? {} : { voice }),
  };
}

type NewTurn = Omit<TurnDoc, '_id' | 'centreId' | 'guestVisit' | 'attemptId' | 'turnId' | 'n' | 'at'>;

/** Stops waiting when the time is over, also if whoever works does not. */
function inTime<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** One marigold for each saved turn (SDD 12.7). From the engine, never from an AI. */
function flowerOf({ content }: VersionDoc, before: State, { state, events }: Played): TurnDoc['flower'] {
  if (events.some(({ event, applied }) => applied && groupOf(content, event) === 'unsafe')) return 'knot';
  const change = (state.vars.trust ?? 0) - (before.vars.trust ?? 0);
  return change > 0 ? 'bloom' : change < 0 ? 'droop' : 'half';
}
