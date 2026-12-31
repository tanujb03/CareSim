import type { Evidence, QueueItem, ScenarioContent } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { createAudit } from '../data/audit.ts';
import type { AttemptDoc, DebriefDoc, ReviewDoc, TurnDoc, VersionDoc } from '../data/collections.ts';
import { migrate } from '../data/migrations.ts';
import { createHandlers } from '../handlers.ts';
import { memoryCounts } from '../http/limits.ts';
import { createLog } from '../http/log.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { playVisit, type Step } from '../modules/debrief/made-up-visit.ts';
import { debriefWork } from '../modules/debrief/work.ts';
import { createIdentity } from '../modules/identity/service.ts';
import { createJobs } from '../modules/platform/jobs.ts';
import { type FeedbackAi, feedbackAi } from './feedback-ai.ts';
import { attemptOf, BATH, saveAssignment, saveVersion } from './practice.ts';
import { TEST_KEYS, testDatabase, testServer } from './server.ts';

/** A batch with its trainer, and visits that somebody has finished, for tests of the review and of the numbers. */

export const HELLO: Step = { text: 'Namaste, Dadaji.', hears: { greeted: 'Namaste' } };
export const ORDER: Step = { text: 'Get up now.', hears: { commanded: 'Get up now' } };
export const HARM: Step = { text: 'I will pull you up.', hears: { used_force: 'pull you up' } };
export const PERHAPS_HARM: Step = { text: 'I will pull you up.', unsure: { used_force: 'pull you up' } };
/** Every goal that needs a judgement is clear. Then there is nothing to look at, unless the rules have found it. */
export const CLEAR: FeedbackAi = { judges: [{}] };

export type Visit = { id: string; trainee: Session; steps?: readonly Step[] };

export async function reviewTools() {
  const database = await testDatabase();
  const { db, client } = database;
  await migrate(db);
  const counts = { short: memoryCounts(), long: memoryCounts() };
  const identity = createIdentity({ ...database, keys: TEST_KEYS, counts });
  const server = await testServer({ handlers: createHandlers({ ...database, identity }), audit: createAudit(db) });
  const log = createLog('info', { write: () => undefined });

  const work = (answers: FeedbackAi = CLEAR) => {
    const { ai } = feedbackAi(answers);
    return createJobs({ client, db, kinds: debriefWork({ db, ai }), log }).runDue();
  };
  const raw = <D extends { _id: string }>(name: string) => db.collection<D>(name);

  /** Somebody of a centre, with a name that only this centre has for them. */
  async function person(centreId: string, roles: Session['roles'], name: string) {
    const session: Session = { userId: newId(), centreId, roles };
    const membershipId = newId();
    await raw('memberships').insertOne({
      ...{ _id: membershipId, centreId, userId: session.userId, name, roles, status: 'active', rev: 0 },
      ...{ login: `${session.userId}@example.org`, nameKey: name },
    } as { _id: string });
    return Object.assign(session, { membershipId, name });
  }

  async function centre({ content = BATH, trainees = 1 }: { content?: ScenarioContent; trainees?: number } = {}) {
    const centreId = newId();
    const [trainer, colleague, stranger, manager, assessor] = [
      await person(centreId, ['trainer'], 'Kavita Deshmukh'),
      await person(centreId, ['trainer'], 'Vijay Kale'),
      await person(centreId, ['trainer'], 'Nobody Here'),
      await person(centreId, ['manager'], 'Sameer Patil'),
      await person(centreId, ['assessor'], 'Meena Rao'),
    ];
    const members = await Promise.all(
      Array.from({ length: trainees }, (_, i) => person(centreId, ['trainee'], `Asha ${i}`)),
    );
    const goalWording = Object.fromEntries(content.criteria.map(({ id }, i) => [id, { en: `Goal ${i + 1}` }]));
    const version = await saveVersion(db, centreId, { content, goalWording });
    const settings = { languages: ['en'], keepMonths: 12, trainersPublishDirectly: false, independentLimit: 3 };
    await raw('centres').insertOne({ _id: centreId, name: 'Centre', code: 'CODE', rev: 0, ...settings } as {
      _id: string;
    });
    const batchId = newId();
    await raw('batches').insertOne({
      ...{ _id: batchId, centreId, name: 'Batch 3', status: 'active', rev: 0, frameworkId: newId() },
      ...{ trainerIds: [trainer.userId, colleague.userId], memberIds: members.map(({ userId }) => userId) },
    } as { _id: string });
    const assignment = await saveAssignment(db, version, { batchId });
    const [trainee] = members;
    if (!trainee) throw new Error('Nobody is in the batch');

    /** A visit that has finished, and nobody has looked at yet. */
    async function played(steps: readonly Step[] = [HELLO], more: Partial<AttemptDoc> = {}): Promise<string> {
      const own = { centreId, traineeId: trainee?.userId ?? '', kind: 'assigned' as const };
      const start = attemptOf(version, { ...own, assignmentId: assignment._id, batchId });
      const { turns, over } = playVisit(version.content, steps, start);
      await raw<AttemptDoc>('attempts').insertOne({ ...start, ...over, ...more });
      if (turns.length > 0) await raw<TurnDoc>('turns').insertMany(turns);
      return start._id;
    }
    /** The same with its feedback, as the worker makes it. */
    async function ready(steps?: readonly Step[], more: Partial<AttemptDoc> = {}, answers: FeedbackAi = CLEAR) {
      const id = await played(steps, more);
      await get(id); // Asks for the feedback, as opening it does.
      await work(answers); // By the rules.
      await work(answers); // By an AI.
      return id;
    }

    const ask = async (method: string, path: string, by: Session, body?: object) => {
      const sent = { method, as: by, headers: { 'x-confirm': 'any' }, ...(body ? { body: JSON.stringify(body) } : {}) };
      const answer = await server.call(`/api/v1${path}`, sent);
      return { status: answer.status, body: answer.json() };
    };
    const of = (id: string, more = '') => `/review/attempts/${id}${more}`;
    const get = (id: string, by: Session = trainer) => ask('GET', of(id), by);
    const read = async (id: string, by: Session = trainer): Promise<Evidence> => (await get(id, by)).body;
    const GOAL = version.content.criteria[0]?.id ?? '';
    const override = async (id: string, more: object = {}, by: Session = trainer) => {
      const { rev } = await read(id, by);
      const body = { id: newId(), rev, criterionId: GOAL, result: 'shown', reason: 'It was good.', evidence: [1] };
      return ask('POST', of(id, '/overrides'), by, { ...body, ...more });
    };
    return {
      ...{ centreId, batchId, version, assignment, GOAL, trainee, members },
      ...{ trainer, colleague, stranger, manager, assessor },
      ...{ played, ready, ask, get, read, override },
      queue: async (query = '', by: Session = trainer): Promise<QueueItem[]> =>
        (await ask('GET', `/review/queue${query}`, by)).body.items,
      scores: (id: string, results: object[], by: Session = trainer) => ask('PUT', of(id, '/scores'), by, { results }),
      comment: (id: string, body: object, by: Session = trainer) =>
        ask('POST', of(id, '/comments'), by, { id: newId(), ...body }),
      complete: async (id: string, more: object = {}, by: Session = trainer) =>
        ask('POST', of(id, '/complete'), by, { rev: (await read(id, by)).rev, strengths: [], ...more }),
      group: (attemptIds: string[], by: Session = trainer) => ask('POST', '/review/complete-group', by, { attemptIds }),
      feedback: (id: string, by: Session = trainee) => ask('GET', `/attempts/${id}/debrief`, by),
      rate: (id: string) => ask('PUT', `/attempts/${id}/self-rating`, trainee, { answer: 3 }),
      disagree: (id: string, about: object, note = 'He laughed.') =>
        ask('POST', `/attempts/${id}/disagreements`, trainee, { id: newId(), about, note }),
      attempt: (id: string) => raw<AttemptDoc>('attempts').findOne({ _id: id }),
      debrief: (id: string) => raw<DebriefDoc>('debriefs').findOne({ attemptId: id }),
      steps: (id: string) => raw<ReviewDoc>('reviews').find({ attemptId: id }).toArray(),
    };
  }
  const close = async () => {
    await server.close();
    await database.close();
  };
  return { ...{ database, db: db as Db, client, raw, work, person, centre, server, close } };
}
export type Centre = Awaited<ReturnType<Awaited<ReturnType<typeof reviewTools>>['centre']>>;
export type { VersionDoc };
