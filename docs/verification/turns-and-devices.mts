import { MongoClient, MongoServerError } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { randomUUID } from 'crypto';
const m = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const c = await new MongoClient(m.getUri()).connect();
const db = c.db('t');
const A = db.collection<any>('attempts'),
  T = db.collection<any>('turns');
await T.createIndex({ attemptId: 1, n: 1 }, { unique: true });
await T.createIndex({ attemptId: 1, turnId: 1 }, { unique: true });
await A.createIndex(
  { assignmentId: 1, traineeId: 1 },
  { unique: true, partialFilterExpression: { open: true } },
);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let TTL = 60000;
async function send(
  id: string,
  o: { turnId: string; expected: number; key: string; keyNo: number; text: string },
  ai = 30,
  crash = false,
): Promise<any> {
  const token = randomUUID(),
    now = new Date();
  const cl = await A.findOneAndUpdate(
    {
      _id: id,
      status: 'active',
      keyNo: o.keyNo,
      key: o.key,
      n: o.expected,
      $or: [{ claim: null }, { 'claim.until': { $lt: now } }],
    },
    { $set: { claim: { token, turnId: o.turnId, until: new Date(+now + TTL) } } },
    { returnDocument: 'after' },
  );
  if (!cl) {
    const t = await T.findOne({ attemptId: id, turnId: o.turnId });
    if (t) return { ok: true, replay: true, n: t.n, reply: t.reply };
    const a = await A.findOne({ _id: id });
    if (a.keyNo !== o.keyNo || a.key !== o.key) return { err: 'DEVICE_MOVED' };
    if (a.n !== o.expected) return { err: 'TURN_OUT_OF_ORDER', n: a.n };
    return { err: 'TURN_IN_PROGRESS' };
  }
  if (crash) throw new Error('crash');
  await sleep(ai);
  const s = c.startSession();
  try {
    let out: any;
    await s.withTransaction(async () => {
      const r = await A.updateOne(
        { _id: id, 'claim.token': token },
        { $set: { claim: null, updated: new Date() }, $inc: { n: 1 } },
        { session: s },
      );
      if (!r.matchedCount) {
        out = { err: 'TURN_LOST' };
        return;
      }
      await T.insertOne(
        {
          _id: randomUUID() as any,
          attemptId: id,
          n: o.expected + 1,
          turnId: o.turnId,
          text: o.text,
          reply: 'r:' + o.text,
        },
        { session: s },
      );
      out = { ok: true, n: o.expected + 1 };
    });
    return out;
  } finally {
    await s.endSession();
  }
}
const move = async (id: string) => {
  const key = randomUUID();
  const r = await A.findOneAndUpdate(
    { _id: id, status: 'active' },
    { $set: { key, claim: null }, $inc: { keyNo: 1 } },
    { returnDocument: 'after' },
  );
  return { key, keyNo: r.keyNo };
};
const mk = async () => {
  const id = randomUUID(),
    key = randomUUID();
  await A.insertOne({
    _id: id,
    assignmentId: id,
    traineeId: 't',
    open: true,
    status: 'active',
    n: 0,
    key,
    keyNo: 1,
    claim: null,
  });
  return { id, key, keyNo: 1 };
};
const hist = async (id: string) =>
  (await T.find({ attemptId: id }).sort({ n: 1 }).toArray()).map((t) => t.n + ':' + t.text).join(' ');
const count = (r: any[]) =>
  r.reduce((a, x) => {
    const k =
      x.status === 'rejected'
        ? 'THROW ' + x.reason?.message?.slice(0, 60)
        : (x.value.err ?? (x.value.replay ? 'replay' : 'saved'));
    a[k] = (a[k] ?? 0) + 1;
    return a;
  }, {} as any);
{
  const a = await mk();
  const t = randomUUID();
  const r = await Promise.allSettled(
    Array.from({ length: 20 }, () => send(a.id, { turnId: t, expected: 0, ...a, text: 'same' })),
  );
  console.log('1 same turn x20:', count(r), '|', await hist(a.id));
  console.log('  retry later:', await send(a.id, { turnId: t, expected: 0, ...a, text: 'same' }));
}
{
  const a = await mk();
  const r = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) =>
      send(a.id, { turnId: randomUUID(), expected: 0, ...a, text: 't' + i }),
    ),
  );
  console.log('2 different turns x20:', count(r), '|', (await hist(a.id)).split(' ').length, 'saved');
}
{
  const a = await mk();
  const p = send(a.id, { turnId: randomUUID(), expected: 0, ...a, text: 'old-device' }, 200);
  await sleep(60);
  const k = await move(a.id);
  const q = await send(a.id, { turnId: randomUUID(), expected: 0, ...k, text: 'new-device' });
  console.log('3 move mid-turn: old', await p, 'new', q, '|', await hist(a.id));
  console.log('  old again:', await send(a.id, { turnId: randomUUID(), expected: 1, ...a, text: 'x' }));
}
{
  TTL = 300;
  const a = await mk();
  const t = randomUUID();
  await send(a.id, { turnId: t, expected: 0, ...a, text: 'c' }, 0, true).catch(() => {});
  console.log('4 crash: immediate retry', await send(a.id, { turnId: t, expected: 0, ...a, text: 'c' }));
  await sleep(320);
  console.log(
    '  after expiry',
    await send(a.id, { turnId: t, expected: 0, ...a, text: 'c' }),
    '|',
    await hist(a.id),
  );
  const b = await mk();
  const u = randomUUID();
  const slow = send(b.id, { turnId: u, expected: 0, ...b, text: 'slow' }, 700);
  await sleep(350);
  const f = await send(b.id, { turnId: u, expected: 0, ...b, text: 'slow' }, 50);
  console.log(
    '5 AI slower than claim, client retried: first',
    await slow,
    'second',
    f,
    '|',
    await hist(b.id),
  );
  TTL = 60000;
}
{
  const a = await mk();
  const mv = await Promise.all([move(a.id), move(a.id)]);
  console.log(
    '6 two devices move together:',
    mv.map((x) => x.keyNo),
  );
  for (const k of mv)
    console.log(
      '  ',
      k.keyNo,
      await send(a.id, { turnId: randomUUID(), expected: 0, ...k, text: 'k' + k.keyNo }),
    );
}
{
  await A.insertOne({ _id: 'x1', assignmentId: 'AS', traineeId: 'T', open: true });
  const e = await A.insertOne({ _id: 'x2', assignmentId: 'AS', traineeId: 'T', open: true }).catch(
    (e) => 'blocked ' + e.code,
  );
  await A.updateOne({ _id: 'x1' }, { $unset: { open: 1 } });
  const g = await A.insertOne({ _id: 'x3', assignmentId: 'AS', traineeId: 'T', open: true }).then(
    () => 'allowed',
  );
  console.log('7 one open attempt:', e, '| after closing:', g);
  const F = await A.insertOne({ _id: 'f1', traineeId: 'T', open: true }).then(() => 'ok');
  const F2 = await A.insertOne({ _id: 'f2', traineeId: 'T', open: true }).catch((e) => 'blocked ' + e.code);
  console.log('8 two FREE attempts (no assignment):', F, F2);
}
{
  let bad = 0;
  for (let r = 0; r < 60; r++) {
    const a = await mk();
    let k: any = a;
    const ps: Promise<any>[] = [];
    for (let i = 0; i < 14; i++) {
      await sleep(Math.random() * 8);
      if (Math.random() < 0.18) k = await move(a.id);
      const cur = (await A.findOne({ _id: a.id })).n;
      ps.push(
        send(
          a.id,
          { turnId: randomUUID(), expected: cur, key: k.key, keyNo: k.keyNo, text: 'z' },
          Math.random() * 15,
        ).catch((e) => ({ err: 'THROW ' + e.message })),
      );
    }
    await Promise.all(ps);
    const ns = (await T.find({ attemptId: a.id }).sort({ n: 1 }).toArray()).map((t) => t.n);
    const n = (await A.findOne({ _id: a.id })).n;
    if (ns.length !== n || ns.some((x, i) => x !== i + 1)) bad++;
  }
  console.log('9 random chaos, 60 attempts: broken histories =', bad);
}
await c.close();
await m.stop();
