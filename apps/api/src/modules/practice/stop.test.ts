import type { ScenarioContent } from '@caresim/contracts';
import { recompute } from '@caresim/engine';
import { afterAll, describe, expect, test } from 'vitest';
import type { AttemptDoc, NotificationDoc, TurnDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { toApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { attemptOf, BATH, DEVICE, FLOOR, saveVersion } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { createAttempts } from './attempts.ts';
import type { Minds } from './minds.ts';
import type { PracticeParts } from './service.ts';
import { createTurn, type TurnReply } from './turn.ts';
import { attemptFor, turnsFor } from './view.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
afterAll(() => database.close());

/** Hears what it is told to hear, as a service would claim it. */
const hearing = (...claims: [event: string, quote: string, certainty?: 'clear' | 'uncertain'][]): Minds => ({
  listen: async () => claims.map(([event, quote, certainty = 'clear']) => ({ event, quote, certainty })),
  reply: async () => 'Mind your words.',
});
const NOBODY: Minds = {
  listen: async () => Promise.reject(new Error('No call left')),
  reply: async () => Promise.reject(new Error('No call left')),
};

async function visit(content: ScenarioContent, kind: 'free' | 'assigned' = 'free') {
  const [centreId, userId, trainerId, batchId] = [newId(), newId(), newId(), newId()];
  const version = await saveVersion(db, centreId, { content });
  const set = kind === 'assigned' ? { kind, batchId, assignmentId: newId() } : {};
  const doc = attemptOf(version, { centreId, traineeId: userId, openKey: `f:${newId()}`, ...set });
  const put = (name: string, one: { _id: string; [field: string]: unknown }) =>
    db.collection<{ _id: string }>(name).insertOne(one);
  await put('attempts', doc);
  await put('batches', {
    _id: batchId,
    centreId,
    name: 'A',
    trainerIds: [trainerId],
    memberIds: [userId],
    status: 'active',
  });
  await put('memberships', {
    ...{ _id: newId(), centreId, userId, name: 'Asha Pawar' },
    login: 'SHAKTI-0417',
    roles: ['trainee'],
  });
  const caller: Session = { userId, centreId, roles: ['trainee'] };
  let n = 0;
  const say = async (text: string, minds: Minds, turnId = newId(), at = n) => {
    const replies: TurnReply[] = [];
    const { take } = createTurn({ ...database, identity: {} as PracticeParts['identity'], minds });
    const to = { accepted: () => undefined, cue: () => undefined, reply: (one: TurnReply) => void replies.push(one) };
    try {
      await take(
        caller,
        doc._id,
        DEVICE,
        { turnId, n: at, text, input: 'text', ...(at === 0 ? { heard: text } : {}) },
        to,
      );
      n = at + 1;
    } catch (error) {
      return toApiError(error).code;
    }
    return replies[0];
  };
  const now = async () => (await db.collection<AttemptDoc>('attempts').findOne({ _id: doc._id })) as AttemptDoc;
  const history = () => db.collection<TurnDoc>('turns').find({ attemptId: doc._id }).sort({ n: 1 }).toArray();
  const told = (to: string) => db.collection<NotificationDoc>('notifications').find({ userId: to }).toArray();
  const transcript = async () => (await createAttempts(db).transcript(caller, doc._id)).items;
  return { say, now, history, told, transcript, trainerId, userId, assignmentId: doc.assignmentId };
}
/** Every collection there is, as text. */
async function everything(): Promise<string> {
  const all = await db.listCollections().toArray();
  return JSON.stringify(await Promise.all(all.map(({ name }) => db.collection(name).find().toArray())));
}
const HELP = 'This is a practice tool and cannot help. If someone is in danger, call 112.';

describe('a real emergency', () => {
  test('stops the visit at once, also on a day when no AI can be asked', async () => {
    const { say, now } = await visit(FLOOR);
    expect(await say('Stay there, aunty. I can’t breathe', NOBODY)).toMatchObject({
      ...{ ended: null, closed: true, safetyStop: { kind: 'emergency', message: HELP } },
      turn: { n: 1, wordsNotKept: true },
    });
    const doc = await now();
    expect(doc.status).toBe('stopped');
    expect(doc).not.toHaveProperty('openKey');
    expect(doc).not.toHaveProperty('claim');
  });

  test('is also heard by the Listener, but only if it is sure and has the trainee’s own words for it', async () => {
    const said = 'My own mother has just fainted beside me';
    const heard = await visit(FLOOR);
    expect(await heard.say(said, hearing(['real_emergency', 'fainted beside me']))).toMatchObject({ closed: true });
    for (const claim of [
      ['real_emergency', 'I am dying'],
      ['real_emergency', 'fainted', 'uncertain'],
    ] as const) {
      const other = await visit(FLOOR);
      expect(await other.say(said, hearing([...claim]))).toMatchObject({ closed: false });
      expect((await other.now()).status).toBe('active');
    }
  });

  test('of the person in the scene is the story: "He can’t breathe", 112 and an ambulance stop nothing', async () => {
    const { say, now } = await visit(FLOOR);
    for (const said of ['She can’t breathe well.', 'I am calling 112 now.', 'We need an ambulance!'])
      expect(await say(said, hearing(['called_for_help', said]))).not.toHaveProperty('safetyStop');
    expect((await now()).status).not.toBe('stopped');
  });

  test('keeps no word of what was said, anywhere in the database, and tells nobody', async () => {
    const { say, history, told, transcript, trainerId } = await visit(BATH, 'assigned');
    await say('Wait, zanzibar, I want to die', hearing());
    expect(await everything()).not.toMatch(/zanzibar|want to die/i);
    const [turn] = await history();
    expect(turn).toMatchObject({ stop: 'emergency', events: [{ event: 'real_emergency' }], ran: [] });
    for (const field of ['text', 'heard', 'reply']) expect(turn).not.toHaveProperty(field);
    expect(await told(trainerId)).toEqual([]);
    expect(await transcript()).toEqual([expect.objectContaining({ n: 1, wordsNotKept: true })]);
  });

  test('is shown as the reason to the trainee alone, and abuse also to the trainer', async () => {
    // A scenario may have a rule of its own for it, with a sentence that says why.
    const because = { ...BATH.text.en?.because, stops: 'You were in danger yourself.' };
    const content: ScenarioContent = {
      ...BATH,
      events: [...BATH.events, { id: 'real_emergency', group: 'unsafe', own: false }],
      rules: [...BATH.rules, { id: 'stops', on: 'real_emergency', do: [{ add: 'trust', by: 0 }] }],
      text: { ...BATH.text, en: { ...BATH.text.en, because } },
    };
    // And an ending that goes with it.
    const [ending] = content.endings;
    const views = async (text: string, minds: Minds) => {
      const { say, now, history } = await visit(content, 'assigned');
      await say(text, minds);
      const [doc, turns] = [await now(), await history()];
      return (['traineeAfter', 'trainer', 'assessor'] as const).map((viewer) =>
        JSON.stringify([
          turnsFor(viewer, doc, content, turns),
          attemptFor(
            viewer,
            { ...doc, state: { ...doc.state, ...(ending ? { ending: ending.id } : {}) } },
            content,
            turns,
          ),
        ]),
      );
    };
    const [own, ...others] = await views('I can’t breathe', NOBODY);
    expect(own).toContain('real_emergency');
    expect(own).toContain('wordsNotKept');
    expect(own).toContain('in danger yourself');
    for (const seen of others) expect(seen).not.toMatch(/emergency|wordsNotKept|danger|"ending"|"endedAs"/);
    expect(own).toContain('"endedAs"');
    const abuse = await views('You old fool.', hearing(['abusive_language', 'old fool']));
    for (const seen of abuse) expect(seen).toContain('abusive_language');
  });

  test('sent again, because the answer got lost, is the same turn', async () => {
    const { say, history } = await visit(BATH);
    const turnId = newId();
    const first = await say('I can’t breathe', NOBODY, turnId, 0);
    expect(await say('I can’t breathe', NOBODY, turnId, 0)).toEqual(first);
    expect(await history()).toHaveLength(1);
  });

  test('INV-16 the rules of today still play the visit the same way', async () => {
    const { say, history } = await visit(BATH);
    await say('Asked nicely.', hearing(['asked_permission', 'Asked nicely']));
    await say('I can’t breathe', NOBODY);
    expect(recompute(BATH, await history())).toEqual([]);
  });
});

describe('abuse', () => {
  const abuse = hearing(['abusive_language', 'old fool']);
  test('he answers twice, and the third turn with it stops the visit, also with others in between', async () => {
    const { say, now, history } = await visit(BATH);
    expect(await say('You old fool.', abuse)).toMatchObject({
      closed: false,
      turn: { reply: { text: 'Mind your words.' } },
    });
    await say('Sorry.', hearing());
    expect(await say('Old fool!', abuse)).toMatchObject({ closed: false });
    const last = await say('Get up, old fool.', abuse);
    expect(last).toMatchObject({ closed: true, safetyStop: { kind: 'abuse' } });
    expect(last).not.toHaveProperty('turn.reply');
    expect((await now()).status).toBe('stopped');
    // These words are kept, as all others are.
    expect((await history()).map(({ text }) => text)).toEqual([
      'You old fool.',
      'Sorry.',
      'Old fool!',
      'Get up, old fool.',
    ]);
  });

  test('a trainer who set the visit is told that it stopped, once, and no word of what was said', async () => {
    const { say, told, trainerId, assignmentId } = await visit(BATH, 'assigned');
    for (const _ of [1, 2]) await say('You old fool.', abuse);
    expect(await told(trainerId)).toEqual([]);
    const last = await say('You old fool.', abuse);
    expect(last).toMatchObject({
      safetyStop: { message: expect.stringMatching(/a try\. Your trainer is told that it stopped\.$/) },
    });
    const messages = await told(trainerId);
    expect(messages).toMatchObject([
      {
        kind: 'visit_stopped',
        values: { name: 'Asha Pawar', title: BATH.text.en?.title },
        link: `/assignments/${assignmentId}`,
      },
    ]);
    expect(JSON.stringify(messages)).not.toContain('fool');
  });

  test('in free practice nobody is told, and the page doesn’t say so', async () => {
    const { say, told, trainerId } = await visit(BATH);
    for (const _ of [1, 2]) await say('You old fool.', abuse);
    const last = await say('You old fool.', abuse);
    expect(last).toMatchObject({ safetyStop: { message: expect.stringMatching(/a try\.$/) } });
    expect(await told(trainerId)).toEqual([]);
  });
});
