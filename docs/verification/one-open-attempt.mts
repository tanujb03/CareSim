import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
const m = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const c = await new MongoClient(m.getUri()).connect();
const A = c.db('t').collection<any>('a');
await A.createIndex(
  { openKey: 1 },
  { unique: true, partialFilterExpression: { openKey: { $type: 'string' } } },
);
const I = async (id: string, k?: string) =>
  A.insertOne({ _id: id, ...(k ? { openKey: k } : {}) })
    .then(() => 'ok')
    .catch((e) => 'blocked ' + e.code);
console.log(
  'assigned',
  await I('1', 'a:AS:T'),
  'again',
  await I('2', 'a:AS:T'),
  '| free bath',
  await I('3', 'f:bath:T'),
  'free fall',
  await I('4', 'f:fall:T'),
  'free bath again',
  await I('5', 'f:bath:T'),
  '| branch',
  await I('6', 'b:1:T'),
  '| closed ones',
  await I('7'),
  await I('8'),
);
await c.close();
await m.stop();
