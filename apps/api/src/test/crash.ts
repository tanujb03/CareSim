import type { ClientSession, Db, MongoClient } from 'mongodb';
import { connectTo } from '../data/connect.ts';
import type { Session } from '../http/session.ts';
import { standIn } from '../modules/practice/minds.ts';
import type { PracticeParts } from '../modules/practice/service.ts';
import { createTurn } from '../modules/practice/turn.ts';

// A server of its own that takes one turn and is ended by force on the way: turn.attack.test.ts starts it. It says
// nothing but the ID of its database session, because a transaction that is cut off goes on without it for a while.

/** After which of the eight steps of SDD 9.1. 7.5: after the turn is written, and before that is final. */
export type CrashAfter = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 7.5 | 8;
export type CrashOrder = {
  readonly uri: string;
  readonly db: string;
  readonly caller: Session;
  readonly id: string;
  readonly device: { readonly key: string; readonly no: number };
  readonly turn: { readonly turnId: string; readonly n: number; readonly text: string; readonly input: 'text' };
  readonly after: CrashAfter;
};

const order = JSON.parse(process.argv[2] ?? '{}') as CrashOrder;
const { after } = order;
/** Nothing is tidied up: no "finally" runs, and no connection is closed. */
const die = (): never => {
  process.kill(process.pid, 'SIGKILL');
  for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
};

const client = await connectTo(order.uri).connect();
const real = client.db(order.db);
let looks = 0;
/** The same database, which ends us at one of the steps. */
const collection = (name: string) => {
  const inner = real.collection<{ _id: string }>(name);
  return Object.assign(Object.create(inner), {
    async findOne(...asked: Parameters<typeof inner.findOne>) {
      const found = await inner.findOne(...asked);
      if (after === 1 && name === 'attempts') die();
      // The first look for this turn is before the claim. The second one asks why there can be none.
      if (name === 'turns') looks++;
      if (after === 3 && looks === 2) die();
      return found;
    },
    async findOneAndUpdate(...asked: Parameters<typeof inner.findOneAndUpdate>) {
      if (after === 6 && name === 'turns') die();
      const saved = await inner.findOneAndUpdate(...asked);
      if (after === 2 && name === 'attempts') die();
      if (after === 7.5 && name === 'turns') die();
      return saved;
    },
  });
};
const db: Db = Object.assign(Object.create(real), { collection });
const watched: MongoClient = Object.create(client, {
  withSession: {
    value: (work: (session: ClientSession) => Promise<unknown>) =>
      client.withSession(async (session) => {
        process.stdout.write(session.id?.id.toString('hex') ?? '');
        return work(session);
      }),
  },
});

const minds = standIn();
const { take } = createTurn({
  ...{ client: watched, db, identity: {} as PracticeParts['identity'] },
  minds: { ...minds, reply: (...asked) => (after === 5 ? die() : minds.reply(...asked)) },
});
await take(order.caller, order.id, order.device, order.turn, {
  accepted: () => undefined,
  cue: () => (after === 4 ? die() : undefined),
  reply: () => (after === 7 ? die() : undefined),
}).catch(() => process.exit(3));
die();
