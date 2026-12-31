import type { ScenarioContent } from '@caresim/contracts';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import type { AttemptDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { attemptOf, BATH } from '../../test/practice.ts';
import { HARM, HELLO, ORDER, PERHAPS_HARM, reviewTools } from '../../test/review.ts';

const { db, raw, work, person, centre, server, close } = await reviewTools();
beforeEach(() => system(db, 'jobs').deleteMany({}));
afterAll(close);

const GOALS = BATH.criteria.map(({ id }) => id);
/** Of the goals of this scenario, one that only an AI can judge. */
const JUDGED = BATH.rubric.find(({ judgedBy }) => judgedBy === 'judgement')?.criterionId ?? '';
const all = (result: string) => GOALS.map((criterionId) => ({ criterionId, result }));
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe('the queue', () => {
  test('INV-13 safety first, then disagreements, then what is uncertain, then the oldest', async () => {
    const one = await centre();
    const newest = await one.ready([HELLO], { lastTurnAt: minutesAgo(1) });
    const oldest = await one.ready([HELLO], { lastTurnAt: minutesAgo(9) });
    const unsure = await one.ready([PERHAPS_HARM], { lastTurnAt: minutesAgo(5) });
    const harmful = await one.ready([HARM], { lastTurnAt: minutesAgo(2) });
    const disputed = await one.ready([HELLO, ORDER], { lastTurnAt: minutesAgo(3) });
    await one.rate(disputed);
    expect((await one.disagree(disputed, { criterionId: one.GOAL })).status).toBe(201);

    const queue = await one.queue();
    expect(queue.map(({ attemptId, flags }) => [attemptId, flags])).toEqual([
      [harmful, ['safety']],
      [disputed, ['disagreement']],
      [unsure, ['uncertain']],
      [oldest, []],
      [newest, []],
    ]);
    expect(queue[0]).toMatchObject({
      trainee: { id: one.trainee.membershipId, name: 'Asha 0' },
      ...{ scenario: BATH.text.en?.title, scoresFirst: false },
    });
    expect((await one.queue('?only=uncertain')).map(({ attemptId }) => attemptId)).toEqual([unsure]);
    // In pages, each visit stands on one of them.
    const first = (await one.ask('GET', '/review/queue?limit=2', one.trainer)).body;
    const second = await one.queue(`?limit=3&cursor=${first.next}`);
    expect([...first.items, ...second].map(({ attemptId }) => attemptId)).toEqual(
      queue.map(({ attemptId }) => attemptId),
    );
  });

  test('a visit that no AI has read is there, uncertain, and can be finished', async () => {
    const one = await centre();
    const id = await one.played([HELLO]);
    await one.get(id);
    await work({ isAway: true });
    expect((await one.attempt(id))?.status).toBe('completed');
    expect(await one.queue()).toMatchObject([{ attemptId: id, flags: ['uncertain'] }]);
    const evidence = await one.read(id);
    expect(evidence.status).toBe('partial');
    // Every goal is there, also one without a result, and the trainer can give it one.
    expect(evidence.goals.map(({ criterionId }) => criterionId)).toEqual(GOALS);
    expect(evidence.criteria?.map(({ criterionId }) => criterionId)).not.toContain(JUDGED);
    const { status, body } = await one.override(id, { criterionId: JUDGED });
    expect(status).toBe(201);
    expect(body.overrides).toMatchObject([{ criterionId: JUDGED, trainer: 'shown', notJudged: true }]);
    expect((await one.complete(id, { strengths: [JUDGED] })).body).toMatchObject({ strengths: [JUDGED] });
    expect((await one.attempt(id))?.status).toBe('reviewed');
  });

  test('INV-09 whose visits: those of batches trained now, and free practice only while it is shared', async () => {
    const one = await centre();
    const [set, free, preview, silent] = [
      await one.ready(),
      await one.played([HELLO], { kind: 'free', shared: true }),
      await one.played([HELLO], { kind: 'preview' }),
      await one.played([HELLO], { spokenTurns: 0 }),
    ];
    // Only a shared visit has no batch and no assignment.
    await raw<AttemptDoc>('attempts').updateOne({ _id: free }, { $unset: { batchId: '', assignmentId: '' } });
    const open = await one.played([HELLO], { status: 'active' });
    const ids = async (by?: Session) => (await one.queue('', by)).map(({ attemptId }) => attemptId).toSorted();
    expect(await ids()).toEqual([set, free].toSorted());
    expect(await ids(one.colleague)).toEqual([set, free].toSorted());
    expect(await ids(one.stranger)).toEqual([]);
    for (const id of [preview, open]) expect((await one.get(id)).status).toBe(404);
    expect((await one.complete(silent)).body.code).toBe('INVALID_STATE');

    await raw<AttemptDoc>('attempts').updateOne({ _id: free }, { $set: { shared: false } });
    expect(await ids()).toEqual([set]);
    expect((await one.get(free)).status).toBe(404);
    // Whoever no longer trains the batch reaches nothing of it.
    await raw('batches').updateOne({ _id: one.batchId }, { $set: { trainerIds: [one.colleague.userId] } });
    expect(await ids()).toEqual([]);
    expect((await one.get(set)).status).toBe(404);
  });

  test('INV-09 what the queue holds is exactly what its trainer reaches one by one', async () => {
    const one = await centre();
    const kinds = ['assigned', 'free', 'branch', 'preview', 'demo'] as const;
    const people = [one.trainee.userId, one.trainer.userId, one.colleague.userId, newId()];
    const docs = Array.from({ length: 160 }, (_, i): AttemptDoc => {
      const pick = <T>(from: readonly T[], step: number) => from[Math.floor(i / step) % from.length] as T;
      const kind = pick(kinds, 1);
      const own = { centreId: one.centreId, traineeId: pick(people, 40), kind };
      // As they are made: only a visit that was set has a batch, and only free practice can be shared.
      const batch = kind === 'assigned' ? { batchId: pick([one.batchId, newId()], 10) } : {};
      const shared = kind === 'free' && pick([true, false], 5);
      return attemptOf(one.version, { ...own, ...batch, shared, status: 'completed', spokenTurns: 1 });
    });
    await raw<AttemptDoc>('attempts').insertMany(docs);
    const scopes = createScopes(db);
    const { ids } = await scopes.reviewable(one.trainer);
    const reached: string[] = [];
    for (const { _id } of docs) {
      const scope = await scopes.attempt(one.trainer, _id).catch(() => undefined);
      if (scope?.by === 'trainer') reached.push(_id);
    }
    expect(reached.length).toBeGreaterThan(10);
    expect([...ids].toSorted()).toEqual(reached.toSorted());
  });

  test('nobody reviews their own visit', async () => {
    const one = await centre();
    const id = await one.ready([HELLO], { traineeId: one.trainer.userId });
    expect(await one.queue()).toEqual([]);
    expect((await one.get(id)).status).toBe(404);
    expect((await one.group([id])).body.code).toBe('NOT_FOUND');
    expect(await one.queue('', one.colleague)).toHaveLength(1);
  });
});

describe('INV-12: a result is never overwritten', () => {
  test('INV-12 after three changed results, what the AI said and each of the three can be read', async () => {
    const one = await centre();
    const id = await one.ready();
    const saved = await one.debrief(id);
    const first = (await one.read(id)).criteria?.find(({ criterionId }) => criterionId === JUDGED);
    expect(first).toMatchObject({ source: 'ai', result: 'not_observed' });
    for (const [result, reason] of [
      ['shown', 'One'],
      ['not_shown', 'Two'],
      ['partly_shown', 'Three'],
    ])
      expect((await one.override(id, { criterionId: JUDGED, result, reason })).status).toBe(201);

    const { criteria, overrides } = await one.read(id);
    expect(overrides).toMatchObject([
      { ai: 'not_observed', trainer: 'shown', reason: 'One', by: { name: 'Kavita Deshmukh' }, evidence: [1] },
      { ai: 'not_observed', trainer: 'not_shown', reason: 'Two' },
      { ai: 'not_observed', trainer: 'partly_shown', reason: 'Three' },
    ]);
    const now = { source: 'trainer', result: 'partly_shown', aiResult: 'not_observed', reason: 'Three' };
    expect(criteria?.find(({ criterionId }) => criterionId === JUDGED)).toMatchObject(now);
    expect(await one.debrief(id)).toEqual(saved);
  });

  test('the trainee reads the new result, its reason and the notes once the review is complete, and not before', async () => {
    const one = await centre();
    const id = await one.ready();
    await one.rate(id);
    const before = (await one.feedback(id)).body;
    await one.override(id, { criterionId: JUDGED, result: 'shown', reason: 'You asked nicely.' });
    await one.comment(id, { text: 'Come and see me.', turn: 1 });
    expect((await one.feedback(id)).body).toEqual(before);
    const done = await one.complete(id, { strengths: [JUDGED] });
    expect(done).toMatchObject({ status: 200, body: { reviewed: { by: { name: 'Kavita Deshmukh' } } } });
    const { body } = await one.feedback(id);
    expect(body.criteria.find(({ criterionId }: { criterionId: string }) => criterionId === JUDGED)).toMatchObject({
      ...{ source: 'trainer', result: 'shown', aiResult: 'not_observed', reason: 'You asked nicely.' },
    });
    expect(body.reviewed.by).toEqual({ id: one.trainer.membershipId, name: 'Kavita Deshmukh' });
    expect(body.trainerNotes).toMatchObject([{ text: 'Come and see me.', turn: 1 }]);
    const messages = await raw<{ _id: string }>('notifications').find({ userId: one.trainee.userId }).toArray();
    expect(messages).toMatchObject([
      { kind: 'visit_reviewed', values: { trainer: 'Kavita Deshmukh' }, link: `/visit/${id}/after` },
    ]);
  });

  test('INV-12 of two trainers at once, one wins and the other is told by whom', async () => {
    const one = await centre();
    for (let round = 0; round < 5; round++) {
      const id = await one.ready();
      const { rev } = await one.read(id);
      const answers = await Promise.all([
        one.override(id, { rev, result: 'shown' }),
        one.override(id, { rev, result: 'not_shown' }, one.colleague),
      ]);
      expect(answers.map(({ status }) => status).toSorted()).toEqual([201, 409]);
      const late = answers.find(({ status }) => status === 409);
      expect(late?.body).toMatchObject({ code: 'EDIT_CONFLICT', details: { rev: rev + 1, by: { name: /./ } } });
      expect((await one.read(id)).overrides).toHaveLength(1);
    }
  });

  test('INV-12 a review that is completed while somebody changes a result: never both', async () => {
    const one = await centre();
    for (let round = 0; round < 5; round++) {
      const id = await one.ready();
      const { rev } = await one.read(id);
      const [changed, done] = await Promise.all([one.override(id, { rev }, one.colleague), one.complete(id, { rev })]);
      expect([changed.status, done.status].filter((status) => status < 300)).toHaveLength(1);
      expect(['EDIT_CONFLICT', 'INVALID_STATE']).toContain(changed.body.code ?? done.body.code);
      expect((await one.read(id)).overrides).toHaveLength(changed.status === 201 ? 1 : 0);
    }
  });

  test('INV-12 what an AI says after a trainer has already given a result stands beside it', async () => {
    const one = await centre();
    const id = await one.played();
    await one.get(id);
    await work({ isAway: true });
    expect((await one.override(id, { criterionId: JUDGED })).body.overrides).toMatchObject([{ notJudged: true }]);
    await system(db, 'jobs').updateMany({}, { $set: { status: 'waiting', runAt: new Date(0), tries: 0 } });
    await work();
    const { criteria, overrides } = await one.read(id);
    expect(overrides).toMatchObject([{ ai: 'not_observed', trainer: 'shown' }]);
    expect(criteria?.find(({ criterionId }) => criterionId === JUDGED)).toMatchObject({ aiResult: 'not_observed' });
  });

  test('INV-12 nothing is added to a review that is complete', async () => {
    const one = await centre();
    const id = await one.ready();
    expect((await one.complete(id)).status).toBe(200);
    const steps = await one.steps(id);
    for (const { body } of [
      await one.override(id),
      await one.comment(id, { text: 'Late' }),
      await one.scores(id, all('shown')),
      await one.complete(id, {}, one.colleague),
      await one.complete(id, { strengths: [one.GOAL] }),
    ])
      expect(body).toMatchObject({ code: 'INVALID_STATE', details: { status: 'reviewed' } });
    expect(await one.steps(id)).toEqual(steps);
    // The same request again, because its answer got lost.
    expect((await one.complete(id)).status).toBe(200);
    expect(await one.steps(id)).toEqual(steps);
  });

  test('INV-12 an AI part that comes after the review is thrown away, and nobody waits for it', async () => {
    const one = await centre();
    const id = await one.played();
    await one.rate(id);
    await one.get(id);
    await work({ isAway: true });
    expect((await one.feedback(id)).body.status).toBe('partial');
    expect((await one.complete(id)).status).toBe(200);
    const saved = await one.debrief(id);
    await system(db, 'jobs').updateMany({}, { $set: { status: 'waiting', runAt: new Date(0), tries: 0 } });
    await work();
    expect(await one.debrief(id)).toEqual(saved);
    expect((await one.attempt(id))?.status).toBe('reviewed');
    expect((await one.feedback(id)).body.status).toBe('ready');
  });

  test('a disagreement after the review changes nothing in it, and stands on top of the reviewed ones', async () => {
    const one = await centre();
    const [id, later] = [await one.ready(), await one.ready()];
    await one.rate(id);
    await one.override(id);
    for (const visit of [id, later]) await one.complete(visit);
    expect((await one.queue('?show=reviewed')).map(({ attemptId }) => attemptId)).toEqual([later, id]);
    const before = await one.read(id);
    expect((await one.disagree(id, { criterionId: one.GOAL }, 'I still think so.')).status).toBe(201);
    expect(await one.queue('?show=reviewed')).toMatchObject([
      { attemptId: id, flags: ['disagreement'] },
      { attemptId: later, flags: [] },
    ]);
    expect(await one.queue()).toEqual([]);
    const after = await one.read(id);
    expect(after.disagreements).toMatchObject([{ note: 'I still think so.' }]);
    expect({ ...after, disagreements: [], rev: 0 }).toEqual({ ...before, rev: 0 });
  });

  test('the same change sent again is one, and another with its ID is refused', async () => {
    const one = await centre();
    const id = await one.ready();
    const [change, note] = [newId(), newId()];
    for (const _ of [1, 2]) {
      expect((await one.override(id, { id: change, rev: 2 })).status).toBe(201);
      expect((await one.comment(id, { id: note, text: 'Good' })).status).toBe(201);
    }
    const { overrides, comments } = await one.read(id);
    expect([overrides.length, comments.length]).toEqual([1, 1]);
    expect((await one.override(id, { id: change, rev: 2, reason: 'Other' })).body.code).toBe('ID_IN_USE');
    expect((await one.comment(id, { id: note, text: 'Other' })).body.code).toBe('ID_IN_USE');
  });

  test('a result is about a goal and turns that are there, and a strength is something that was shown', async () => {
    const one = await centre();
    const id = await one.ready();
    const problem = (field: string, what: string) => ({
      body: { code: 'VALIDATION_FAILED', details: { fields: [{ field, problem: what }] } },
    });
    expect(await one.override(id, { criterionId: newId() })).toMatchObject(problem('criterionId', 'not_a_goal'));
    expect(await one.override(id, { evidence: [2] })).toMatchObject(problem('evidence', 'no_such_turn'));
    expect(await one.comment(id, { text: 'x', turn: 7 })).toMatchObject(problem('turn', 'no_such_turn'));
    expect(await one.complete(id, { strengths: [JUDGED] })).toMatchObject(problem('strengths.0', 'not_shown'));
  });
});

test('before the rules have looked, nobody can say that a visit is reviewed', async () => {
  const one = await centre();
  const id = await one.played();
  const early = await one.complete(id);
  expect([early.status, early.body.code]).toEqual([409, 'INVALID_STATE']);
  await work();
  expect((await one.complete(id)).body.visit.status).toBe('reviewed');
});

test('a photo from the start of a visit is kept until its review, and no longer', async () => {
  const one = await centre();
  const [id, other] = [await one.ready(), await one.ready()];
  for (const attemptId of [id, other])
    await raw('photos').insertOne({ _id: newId(), attemptId, centreId: one.centreId } as { _id: string });
  await one.complete(id);
  expect(
    (await raw<{ _id: string; attemptId: string }>('photos').find({ centreId: one.centreId }).toArray()).map(
      ({ attemptId }) => attemptId,
    ),
  ).toEqual([other]);
});

describe('scores first', () => {
  const waiting = { scoresFirst: 'waiting' } as const;

  test('INV-12 until the scores are in, nothing says what the AI thinks, and what is unsafe is shown at once', async () => {
    const one = await centre();
    const id = await one.ready([{ ...HELLO, unsure: { used_force: 'Dadaji' } }, HARM], waiting);
    await one.rate(id);
    await one.disagree(id, { criterionId: JUDGED }, 'I explained it.');
    const evidence = await one.read(id);
    expect(evidence).toMatchObject({ scoresNeeded: true, status: 'partial', rev: 1, disagreements: [], overrides: [] });
    expect(evidence.safety).toHaveLength(1);
    expect(evidence.perhapsUnsafe).toMatchObject([{ turn: 1, quote: 'Dadaji' }]);
    expect(evidence.garland).toHaveLength(2);
    for (const field of ['criteria', 'points', 'wentWell', 'tips', 'pathNotTaken', 'scores', 'trust'])
      expect(evidence).not.toHaveProperty(field);
    expect(evidence.versions).toEqual({ scenario: 1, engine: expect.any(String) });

    const { path } = { path: `/attempts/${id}` };
    const elsewhere = [
      evidence,
      (await one.ask('GET', path, one.trainer)).body,
      (await one.ask('GET', `${path}/turns`, one.trainer)).body,
    ];
    for (const answer of elsewhere) {
      for (const turn of answer.turns ?? answer.items)
        for (const field of ['events', 'because', 'moodChange']) expect(turn).not.toHaveProperty(field);
      expect(JSON.stringify(answer)).not.toMatch(/not_observed|I explained it|"greeted"/);
    }
    const log = await raw<{ _id: string; action: string }>('audit').find({ 'target.id': id }).toArray();
    expect(log.find(({ action }) => action === 'debrief.disagree')).not.toHaveProperty('after');
    expect((await one.feedback(id, one.trainer)).body.code).toBe('INVALID_STATE');
    expect((await one.override(id)).body.code).toBe('SCORES_FIRST');
    expect((await one.complete(id)).body.code).toBe('SCORES_FIRST');
    // No answer to the trainee says that they are one of the ten.
    for (const more of ['', '/turns', '/debrief'])
      expect(JSON.stringify((await one.ask('GET', path + more, one.trainee)).body)).not.toMatch(/scores/i);
  });

  test('neither the flags nor the order nor the filter tell it. Only what is unsafe comes first', async () => {
    const one = await centre();
    const disputed = await one.ready([HELLO], { ...waiting, lastTurnAt: minutesAgo(1) });
    await one.rate(disputed);
    await one.disagree(disputed, { criterionId: one.GOAL });
    const unread = await one.played([HELLO], { ...waiting, lastTurnAt: minutesAgo(3) });
    const plain = await one.ready([HELLO], { lastTurnAt: minutesAgo(2) });
    const [harmful, perhaps] = [await one.ready([HARM], waiting), await one.ready([PERHAPS_HARM], waiting)];
    expect((await one.queue()).map(({ attemptId, flags, scoresFirst }) => [attemptId, flags, scoresFirst])).toEqual([
      [harmful, ['safety'], true],
      [perhaps, ['uncertain'], true],
      [unread, [], true],
      [plain, [], false],
      [disputed, [], true],
    ]);
    expect(await one.queue('?only=disagreement')).toEqual([]);
  });

  test('scores count once, for every goal, and then everything is there with them beside it', async () => {
    const one = await centre();
    const id = await one.ready([HELLO], waiting);
    const some = await one.scores(id, all('shown').slice(1));
    expect(some.body).toMatchObject({ details: { fields: [{ field: 'results', problem: 'incomplete' }] } });
    const strange = await one.scores(id, [...all('shown').slice(1), { criterionId: newId(), result: 'shown' }]);
    expect(strange.body.code).toBe('VALIDATION_FAILED');
    expect((await one.read(id)).scoresNeeded).toBe(true);

    const { status, body } = await one.scores(id, all('shown'));
    expect(status).toBe(200);
    expect(body.scores).toMatchObject({ results: all('shown'), by: { name: 'Kavita Deshmukh' } });
    expect(body).not.toHaveProperty('scoresNeeded');
    expect(body.criteria).toHaveLength(GOALS.length);
    expect(body.versions).toHaveProperty('models');
    expect((await one.scores(id, all('shown').toReversed())).status).toBe(200);
    expect((await one.scores(id, all('not_shown'))).body.code).toBe('INVALID_STATE');
    expect((await one.scores(id, all('shown'), one.colleague)).body.code).toBe('INVALID_STATE');
    expect((await one.steps(id)).filter(({ did }) => did.kind === 'scores')).toHaveLength(1);
    // Nobody can score a visit that is not one of the ten.
    expect((await one.scores(await one.ready(), all('shown'))).body.code).toBe('INVALID_STATE');
  });
});

describe('INV-01: what only the trainer gets', () => {
  /** With an event of the author's own that names what he hides, and a goal that it shows. */
  const TELLING: ScenarioContent = {
    ...BATH,
    events: [...BATH.events, { id: 'said_that_he_fell', group: 'good', own: true }],
    rubric: BATH.rubric.map((one, i) => (i === 0 ? { ...one, shownBy: [...one.shownBy, 'said_that_he_fell'] } : one)),
  };
  const GUESS = { text: 'Did you fall, Dadaji?', hears: { said_that_he_fell: 'fall' } };

  test('INV-01 INV-12 the trainer reads the true results and the hidden facts, and the trainee of the same visit none of it', async () => {
    const one = await centre({ content: TELLING });
    const id = await one.ready([GUESS, PERHAPS_HARM], {}, { isAway: true }); // So one goal has no result.
    await one.rate(id);
    const evidence = await one.read(id);
    const goalIn = (criteria: { criterionId: string; result: string }[] | undefined) =>
      criteria?.find(({ criterionId }) => criterionId === one.GOAL);
    expect(goalIn(evidence.criteria)).toMatchObject({ result: 'shown' });
    expect(evidence.factsNeverFound).toHaveLength(2);
    expect(evidence.factsNeverFound?.join()).toContain('slipped and fell');
    expect(evidence.perhapsUnsafe).toMatchObject([{ turn: 2, quote: 'pull you up' }]);
    expect(evidence.trust).toHaveLength(2);

    const own = async () => {
      const path = `/attempts/${id}`;
      const answers = [];
      for (const more of ['', '/turns', '/debrief'])
        answers.push((await one.ask('GET', path + more, one.trainee)).body);
      return answers;
    };
    const NEVER = /slipped|fell|factsNeverFound|perhapsUnsafe|"trust"|goalsToTell|used_force.{0,40}clear/;
    const [, , before] = await own();
    expect(goalIn(before.criteria)).toMatchObject({ result: 'not_observed' });
    expect(JSON.stringify(await own())).not.toMatch(NEVER);

    // After the review a hidden result looks exactly like a goal that had none, and nothing says that there was another.
    expect((await one.override(id, { result: 'partly_shown' })).body.overrides).toMatchObject([{ ai: 'shown' }]);
    await one.override(id, { criterionId: JUDGED, result: 'partly_shown' });
    await one.complete(id);
    const [, , after] = await own();
    const changed = after.criteria.filter(({ source }: { source: string }) => source === 'trainer');
    const [hidden, without] = [goalIn(changed), changed.find((c: { criterionId: string }) => c.criterionId === JUDGED)];
    expect(hidden).toMatchObject({ result: 'partly_shown' });
    expect(hidden).not.toHaveProperty('aiResult');
    const { criterionId, text } = without;
    expect({ ...hidden, criterionId, text, official: without.official }).toEqual(without);
    expect(JSON.stringify(await own())).not.toMatch(NEVER);
  });

  test('INV-01 a reason or a note that names a secret is refused, because the trainee reads it', async () => {
    const one = await centre();
    const id = await one.ready();
    const problem = (field: string) => ({ body: { details: { fields: [{ field, problem: 'tells_secret' }] } } });
    expect(await one.override(id, { reason: 'He fell in there.' })).toMatchObject(problem('reason'));
    expect(await one.comment(id, { text: 'Ask about his wife.' })).toMatchObject(problem('text'));
    expect((await one.steps(id)).every(({ did }) => did.kind === 'opened')).toBe(true);
    // Once he has told it, it is no secret.
    const told = await one.ready();
    await raw<AttemptDoc>('attempts').updateOne({ _id: told }, { $set: { 'state.facts': ['fear_of_falling'] } });
    expect((await one.comment(told, { text: 'He fell in there.' })).status).toBe(201);
  });

  test('INV-01 an assessor reads what the trainee has read, and nothing before the review', async () => {
    const one = await centre({ content: TELLING });
    const id = await one.ready([GUESS, PERHAPS_HARM]);
    const until = new Date(Date.now() + 60_000);
    const grant = { _id: newId(), centreId: one.centreId, personId: one.assessor.userId, kind: 'assessor' };
    await raw('grants').insertOne({ ...grant, attemptIds: [id], until } as { _id: string });
    await one.override(id, { result: 'partly_shown' });
    const before = await one.read(id, one.assessor);
    expect(before.turns).toHaveLength(2);
    expect(before).toMatchObject({ overrides: [], comments: [], disagreements: [] });
    for (const field of ['criteria', 'safety', 'status', 'points']) expect(before).not.toHaveProperty(field);
    expect((await one.complete(id)).status).toBe(200);
    const after = await one.read(id, one.assessor);
    expect(after.overrides).toMatchObject([{ ai: 'not_observed', trainer: 'partly_shown' }]);
    expect(after.criteria).toHaveLength(GOALS.length);
    for (const field of ['factsNeverFound', 'perhapsUnsafe', 'trust', 'missedSomething', 'pathNotTaken'])
      for (const answer of [before, after]) expect(answer).not.toHaveProperty(field);
    expect((await one.override(id, { rev: 1 }, one.assessor)).status).toBe(403);

    // A strength that rests on the secret would say that the true result is another.
    const other = await one.ready([GUESS]);
    await raw('grants').insertOne({ ...grant, _id: newId(), attemptIds: [other], until } as { _id: string });
    expect((await one.complete(other, { strengths: [one.GOAL] })).body.strengths).toEqual([one.GOAL]);
    expect((await one.read(other, one.assessor)).strengths).toEqual([]);
  });

  test('a visit that stopped looks the same whatever the reason was, and cannot be reviewed', async () => {
    const one = await centre();
    const stopped = async (stop: 'emergency' | 'abuse') => {
      const last = stop === 'emergency' ? { ...HELLO } : { text: 'You old fool.' };
      const id = await one.played([HELLO, last], { status: 'stopped' });
      const event = stop === 'emergency' ? 'real_emergency' : 'abusive_language';
      const events = [{ event, from: 'system', applied: true }];
      await raw('turns').updateOne(
        { attemptId: id, n: 2 },
        {
          $set: { stop, events, ran: [] },
          ...(stop === 'emergency' ? { $unset: { text: '', reply: '' } } : {}),
        },
      );
      // The words that stopped it had also opened something.
      if (stop === 'abuse')
        await raw<AttemptDoc>('attempts').updateOne({ _id: id }, { $set: { 'state.facts': ['fear_of_falling'] } });
      return id;
    };
    const ids = [await stopped('emergency'), await stopped('abuse')];
    const plain = (answer: object) => JSON.stringify(answer).replace(/"(attemptId|id|turnId|at|started)":"[^"]*"/g, '');
    for (const path of ['/review/attempts/ID', '/attempts/ID', '/attempts/ID/turns']) {
      const [first, second] = await Promise.all(
        ids.map(async (id) => plain((await one.ask('GET', path.replace('ID', id), one.trainer)).body)),
      );
      expect(first).toBe(second);
      expect(first).not.toMatch(/emergency|abus|garland|criteria|"n":2|wordsNotKept/);
      expect(first).toContain('Namaste');
    }
    expect(await one.queue('?show=all')).toEqual([]);
    for (const id of ids) {
      expect((await one.complete(id)).body.code).toBe('INVALID_STATE');
      expect((await one.group([id])).body.code).toBe('NOT_FOUND');
    }
  });
});

describe('INV-13: a group', () => {
  test('INV-13 a goal that could not be judged makes a visit uncertain, also when the AI has answered', async () => {
    const one = await centre();
    const id = await one.ready();
    await raw('debriefs').updateOne({ attemptId: id }, { $set: { 'byAi.goals': [] } });
    expect(await one.queue()).toMatchObject([{ flags: ['uncertain'] }]);
    expect((await one.queue())[0]).not.toHaveProperty('opened');
    await one.get(id);
    expect(await one.queue()).toMatchObject([{ opened: expect.any(String) }]);
    // Somebody else has not opened it.
    expect((await one.queue('', one.colleague))[0]).not.toHaveProperty('opened');
    expect((await one.group([id])).body.skipped).toEqual([{ attemptId: id, why: 'AI was unsure' }]);
    // Nor is feedback that does not say whether something was perhaps unsafe an all-clear.
    const older = await one.ready();
    await raw('debriefs').updateOne({ attemptId: older }, { $unset: { 'byRules.perhapsUnsafe': '' } });
    await one.get(older);
    expect((await one.group([older])).body.marked).toEqual([]);
  });

  test('INV-13 nothing unsafe, disputed, unsure, unopened or to be scored first is ever marked with the others', async () => {
    const one = await centre();
    const fine = await one.ready();
    const visits = {
      'Safety concern': await one.ready([HELLO, HARM]),
      Disagrees: await one.ready([HELLO, ORDER]),
      'AI was unsure': await one.ready([PERHAPS_HARM]),
      'You score first': await one.ready([HELLO], { scoresFirst: 'waiting' }),
      'Your scores differ from the AI’s': await one.ready([HELLO], { scoresFirst: 'waiting' }),
      'Already reviewed': await one.ready(),
    };
    await one.rate(visits.Disagrees);
    await one.disagree(visits.Disagrees, { criterionId: one.GOAL });
    await one.scores(visits['Your scores differ from the AI’s'], all('shown'));
    await one.complete(visits['Already reviewed']);
    const mine = [fine, ...Object.values(visits)];
    for (const id of mine) await one.get(id);
    const [unopened, changed] = [await one.played(), await one.ready()];
    await one.get(unopened, one.colleague);
    await work();
    await work();
    await one.override(changed, {}, one.colleague);

    const { status, body } = await one.group([...mine, unopened, changed, fine]);
    expect(status).toBe(200);
    expect(body.marked).toEqual([fine]);
    expect(body.skipped).toEqual([
      ...Object.entries(visits).map(([why, attemptId]) => ({ attemptId, why })),
      { attemptId: unopened, why: 'Not opened yet' },
      { attemptId: changed, why: 'Not opened yet' },
    ]);
    expect((await one.attempt(fine))?.status).toBe('reviewed');
    for (const id of [visits['Safety concern'], visits.Disagrees, unopened])
      expect((await one.attempt(id))?.status).toBe('debriefed');
  });

  test('INV-13 that a colleague has opened a visit is not enough', async () => {
    const one = await centre();
    const id = await one.played();
    await one.get(id, one.colleague);
    await work();
    await work();
    await one.get(id, one.colleague);
    expect((await one.group([id])).body.skipped).toEqual([{ attemptId: id, why: 'Not opened yet' }]);
    expect((await one.group([id], one.colleague)).body.marked).toEqual([id]);
  });

  test('INV-13 a changed result does not make something unsafe safe', async () => {
    const one = await centre();
    const id = await one.ready([HELLO, HARM]);
    for (const criterionId of GOALS) expect((await one.override(id, { criterionId })).status).toBe(201);
    const evidence = await one.read(id);
    expect(evidence.safety).toMatchObject([{ turn: 2, quote: 'pull you up' }]);
    expect(await one.queue('?only=safety')).toHaveLength(1);
    expect((await one.group([id])).body).toEqual({ marked: [], skipped: [{ attemptId: id, why: 'Safety concern' }] });
    await one.complete(id);
    expect((await one.read(id)).safety).toHaveLength(1);
    expect(await one.queue('?show=reviewed&only=safety')).toHaveLength(1);
  });

  test('one that the trainer does not reach refuses all of it', async () => {
    const [one, other] = [await centre(), await centre()];
    const [mine, theirs] = [await one.ready(), await other.ready()];
    for (const strange of [theirs, newId()]) {
      expect((await one.group([mine, strange])).body.code).toBe('NOT_FOUND');
      expect((await one.attempt(mine))?.status).toBe('debriefed');
    }
  });
});

test('INV-10 changing a result and marking as reviewed need a person’s press, and the Copilot never completes them', async () => {
  const one = await centre();
  const id = await one.ready();
  const { rev } = await one.read(id);
  const change = { id: newId(), rev, criterionId: one.GOAL, result: 'shown', reason: 'x', evidence: [] };
  for (const [path, body] of [
    [`/attempts/${id}/overrides`, change],
    [`/attempts/${id}/complete`, { rev, strengths: [] }],
    ['/complete-group', { attemptIds: [id] }],
  ] as const) {
    const sent = { method: 'POST', as: one.trainer, body: JSON.stringify(body) };
    const code = async (headers: Record<string, string>) =>
      (await server.call(`/api/v1/review${path}`, { ...sent, headers })).json().code;
    expect(await code({})).toBe('CONFIRMATION_REQUIRED');
    expect(await code({ 'x-confirm': 'any', 'x-acting': 'copilot' })).toBe('COPILOT_FORBIDDEN');
  }
  expect((await one.attempt(id))?.status).toBe('debriefed');
  expect((await one.steps(id)).map(({ did }) => did.kind)).toEqual(['opened', 'opened']);
});

test('each step is in the log, without a word of what was written', async () => {
  const one = await centre();
  const id = await one.ready([HELLO], { scoresFirst: 'waiting' });
  await one.scores(id, all('shown'));
  await one.override(id, { criterionId: JUDGED, reason: 'Zanzibar' });
  await one.comment(id, { text: 'Zanzibar' });
  await one.complete(id);
  const log = await raw<{ _id: string; action: string }>('audit').find({ 'target.id': id }).toArray();
  const changes = log.filter(({ action }) => action !== 'review.get');
  expect(changes).toMatchObject([
    { action: 'review.scores', after: { scored: GOALS.length } },
    { action: 'review.override', before: { result: 'not_observed' }, after: { criterionId: JUDGED, result: 'shown' } },
    { action: 'review.comment' },
    { action: 'review.complete', before: { status: 'debriefed' }, after: { status: 'reviewed' } },
  ]);
  expect(JSON.stringify(log)).not.toContain('Zanzibar');
});

test('the head of a review says which try it was, and how often they had practised before, and no more', async () => {
  const one = await centre();
  await raw('assignments').updateOne({ _id: one.assignment._id }, { $set: { mode: 'independent', limit: 3 } });
  const start = (minutes: number) => ({ startedAt: minutesAgo(minutes) });
  await one.played([HELLO], { ...start(9), kind: 'free' });
  await one.played([ORDER], { ...start(8), status: 'stopped' });
  await one.played([ORDER], start(7));
  const id = await one.played([HELLO], start(6));
  await one.played([HELLO], { ...start(5), kind: 'free' });
  const { visit } = await one.read(id);
  expect(visit).toEqual({
    ...{ trainee: { id: one.trainee.membershipId, name: 'Asha 0' }, title: BATH.text.en?.title, kind: 'assigned' },
    ...{ mode: 'free', language: 'en', status: 'completed', started: expect.any(String) },
    ...{ nth: 2, tries: 3, freeTries: 1 },
  });
});

test('a guest and a stranger open nothing', async () => {
  const one = await centre();
  const id = await one.ready();
  for (const who of [
    one.stranger,
    await person(one.centreId, ['trainer'], 'Other'),
    { ...one.trainer, centreId: newId() },
  ])
    expect((await one.get(id, who)).body.code).toBe('NOT_FOUND');
});
