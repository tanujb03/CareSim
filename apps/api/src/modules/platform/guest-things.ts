import { readFileSync } from 'node:fs';
import { dayInIndia, type ScenarioContent } from '@caresim/contracts';
import { ENGINE_VERSION, keepProven, playTurn, startState, type TurnEvent } from '@caresim/engine';
import type { ClientSession, Db } from 'mongodb';
import { z } from 'zod';
import { now } from '../../clock.ts';
import type { AttemptDoc, DebriefDoc, ReviewDoc, ReviewStep, TurnDoc } from '../../data/collections.ts';
import {
  GUEST_SCENARIO,
  type GuestThings,
  guestBatch,
  guestPerson,
  guestScenario,
  guestTrainee,
  guestVersion,
  saveForGuest,
  scenarioDocs,
} from '../../data/guest-centre.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { newToken } from '../../keyed.ts';
import { firstVersion } from '../debrief/ask.ts';
import { pathInThread } from '../debrief/path.ts';
import { pickByRules } from '../debrief/pick.ts';
import { hashOfKey } from '../practice/attempts.ts';
import { flowerOf } from '../practice/turn.ts';
import { cueOf, endedAs, preparedLine, titlesOf } from '../practice/view.ts';

// What a guest finds as a trainer and as a reviewer: visits to look at, and a scenario to decide about. Each guest gets
// copies that are theirs from the start. So they can really do something with them, by the same rules as everybody else,
// and nobody can touch what another guest has (INV-22).

const hoursAgo = z.int().min(0);
const Visits = z.strictObject({
  about: z.string(),
  batch: z.string(),
  dueInDays: z.int().min(1),
  visits: z.array(
    z.strictObject({
      trainee: z.int(),
      hoursAgo,
      selfRating: z.int().min(1).max(5),
      /** The event that they say was judged wrongly. */
      disagrees: z.strictObject({ with: z.string(), note: z.string() }).optional(),
      reviewed: z.strictObject({ comment: z.string(), turn: z.int() }).optional(),
      turns: z.array(
        z.strictObject({
          said: z.string(),
          /** Each event with the words that show it, as a Listener would give them (INV-03). */
          heard: z.record(z.string(), z.string()),
          body: z.array(z.enum(['came_to_level', 'gave_space'])).optional(),
        }),
      ),
    }),
  ),
  waiting: z.strictObject({ scenario: z.string(), note: z.string(), hoursAgo }),
});
type Visit = z.infer<typeof Visits>['visits'][number];
const readVisits = () =>
  Visits.parse(JSON.parse(readFileSync(new URL('../../../../../content/demo/visits.json', import.meta.url), 'utf8')));

const HOUR = 3_600_000;
/** Between two turns of a visit that nobody has really made. */
const PAUSE = 40_000;

type PlayedTurn = Omit<TurnDoc, '_id' | 'centreId' | 'attemptId' | 'turnId' | 'at'>;

/** The real rules engine plays what was written down. He answers with his prepared lines, and they are marked so. */
function play(content: ScenarioContent, { turns }: Visit) {
  let state = startState(content);
  return turns.map(({ said, heard, body = [] }, i): PlayedTurn => {
    const quotes = Object.entries(heard).map(([event, quote]) => ({ event, quote, certainty: 'clear' as const }));
    const proven = keepProven(said, quotes);
    if (proven.length < quotes.length) throw new Error(`These words show something that is not in them: ${said}`);
    const moved = body.map((event): TurnEvent => ({ event, from: 'body', source: 'button' }));
    const result = playTurn(content, state, [...moved, ...proven]);
    if (!result.ok) throw new Error('The rules do not settle');
    const [before, n] = [state, i + 1];
    state = result.state;
    const closes = i === turns.length - 1;
    if (closes !== (state.ending !== undefined)) throw new Error(`The visit does not end where it should: ${said}`);
    const { text } = preparedLine(content, before, state, { language: 'en', n });
    return {
      ...{ n, text: said, input: 'text', ...(body.length > 0 ? { body: body.map(tapped) } : {}) },
      ...{ events: result.events, ran: result.ran.map(({ rule, event }) => ({ rule, event })), state },
      ...{ engine: ENGINE_VERSION, flower: flowerOf({ content }, before, result), closes },
      ...{ cue: cueOf(content, state, 'en').cue, reply: { text, language: 'en', prepared: true } },
    };
  });
}
const tapped = (event: 'came_to_level' | 'gave_space') => ({ event, source: 'button' as const });

async function prepare() {
  const { batch, dueInDays, visits, waiting } = readVisits();
  const { content } = guestScenario('bath');
  const played = await Promise.all(
    visits.map(async (visit) => {
      const turns = play(content, visit);
      const state = turns.at(-1)?.state ?? startState(content);
      const whole = turns.map((turn) => ({
        ...turn,
        _id: '',
        centreId: '',
        attemptId: '',
        turnId: '',
        at: new Date(0),
      }));
      const path = await pathInThread(content, whole);
      return { visit, turns, state, byRules: pickByRules({ content, attempt: { state }, turns: whole, path }) };
    }),
  );
  const { content: undecided } = guestScenario(waiting.scenario);
  return { batchId: guestBatch(batch), dueInDays, content, played, waiting, undecided };
}

export function createGuestThings(db: Db) {
  // The same for all guests, so it is worked out once. A mistake in the file is not kept.
  let prepared: ReturnType<typeof prepare> | undefined;
  const ready = () => {
    prepared ??= prepare().catch((error) => {
      prepared = undefined;
      throw error;
    });
    return prepared;
  };

  return async function thingsFor(guest: Session): Promise<(session: ClientSession) => Promise<void>> {
    const { batchId, dueInDays, content, played, waiting, undecided } = await ready();
    const time = now().getTime();
    const { userId: trainer } = guestPerson('trainer');
    const { scenarioId } = GUEST_SCENARIO;
    const { _id: versionId, n: version } = await guestVersion(db);
    const title = titlesOf(content);
    const stamp = (at: Date) => ({ rev: 0, changedBy: trainer, changedAt: at });

    const assignmentId = newId();
    const assignment = {
      ...{
        _id: assignmentId,
        batchId,
        scenarioId,
        version,
        title,
        status: 'open' as const,
        mode: 'guided' as const,
      },
      ...{ languages: Object.keys(content.text), inputs: 'both' as const, camera: 'off' as const, supervised: false },
      ...{ hints: true, due: dayInIndia(new Date(time + dueInDays * 24 * HOUR)) },
      ...stamp(new Date(time - 72 * HOUR)),
    };

    const visits = played.map(({ visit, turns, state, byRules }) => {
      const attemptId = newId();
      const start = time - visit.hoursAgo * HOUR;
      const at = (n: number) => new Date(start + n * PAUSE);
      const over = at(turns.length);
      const ending = endedAs(content, state);
      const attempt: Omit<AttemptDoc, 'centreId'> = {
        ...{ _id: attemptId, traineeId: guestTrainee(visit.trainee), batchId, assignmentId, kind: 'assigned' },
        ...{ mode: 'guided', scenarioId, versionId, title, language: 'en', camera: 'off', shared: false, state },
        ...{ n: turns.length, spokenTurns: turns.length, garland: turns.map(({ flower }) => flower) },
        ...(ending === undefined ? {} : { endedAs: ending }),
        // No AI has looked at these, and the feedback says so: it holds what the rules saw, and nothing else.
        status: visit.reviewed ? 'reviewed' : 'debriefed',
        ...{ startedAt: at(0), lastTurnAt: over, updatedAt: over },
        device: { no: 1, hash: hashOfKey(newToken()), chance: '', signInId: newId(), since: at(0), turn: 0 },
      };
      const point = byRules.points.find(({ event }) => event === visit.disagrees?.with);
      if (visit.disagrees && !point) throw new Error('Nobody can disagree with what the feedback does not say');
      const debrief: Omit<DebriefDoc, 'centreId'> = {
        ...{ ...firstVersion(attemptId), byRules, selfRating: { answer: visit.selfRating } },
        ...(visit.disagrees && point
          ? { disagreements: [{ id: newId(), about: { pointId: point.id }, note: visit.disagrees.note }] }
          : {}),
      };
      const step = (did: ReviewStep, minutes: number): Omit<ReviewDoc, 'centreId'> => ({
        ...{ _id: newId(), attemptId, by: trainer, did, createdAt: new Date(over.getTime() + minutes * 60_000) },
      });
      const reviews = visit.reviewed
        ? [
            step({ kind: 'opened', read: 1 }, 60),
            step({ kind: 'comment', text: visit.reviewed.comment, turn: visit.reviewed.turn }, 63),
            step({ kind: 'complete', strengths: [], read: 1 }, 64),
          ]
        : [];
      return {
        attempt,
        debrief,
        reviews,
        turns: turns.map((turn) => ({ ...turn, ...idsOf(attemptId), at: at(turn.n) })),
      };
    });

    const sent = new Date(time - waiting.hoursAgo * HOUR);
    const ids = { scenarioId: newId(), versionId: newId() };
    const toDecide = scenarioDocs(
      undecided,
      ids,
      { n: 1, at: sent },
      {
        ...{ status: 'in_review', note: waiting.note },
        // What the whole walk finds in it, and nothing else. A test compares.
        findings: Object.keys(undecided.text).map((language) => ({
          ...{ code: 'CHK-15', level: 'warning', place: `text.${language}`, message: 'A language missing approval' },
        })),
      },
    );
    const things: GuestThings = {
      assignments: [assignment],
      attempts: visits.map(({ attempt }) => attempt),
      turns: visits.flatMap(({ turns }) => turns),
      debriefs: visits.map(({ debrief }) => debrief),
      reviews: visits.flatMap(({ reviews }) => reviews),
      scenarios: [toDecide.scenario],
      scenarioVersions: [toDecide.version],
    };
    return (session) => saveForGuest(db, guest, things, session);
  };
}
const idsOf = (attemptId: string) => ({ _id: newId(), turnId: newId(), attemptId });
