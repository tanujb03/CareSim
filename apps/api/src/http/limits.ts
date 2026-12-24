import { createHmac } from 'node:crypto';
import { type ErrorCode, type LimitGroup, RATE_LIMITS } from '@caresim/contracts';
import type { Collection } from 'mongodb';
import { now } from '../clock.ts';
import { ApiError } from './errors.ts';

type Count = { readonly count: number; readonly until: Date };

/** Counts for a time that starts with the first request. */
export type CountStore = {
  add(group: string, who: string, seconds: number): Promise<Count>;
  read(group: string, who: string): Promise<Count | undefined>;
};

const SWEEP_AT = 10_000;

export function memoryCounts(): CountStore {
  const counts = new Map<string, Count>();
  const running = (key: string) => {
    const found = counts.get(key);
    return found && found.until > now() ? found : undefined;
  };
  return {
    async add(group, who, seconds) {
      const key = `${group}:${who}`;
      // Old counts are dropped only when there are many, so memory stays small without a timer.
      if (counts.size >= SWEEP_AT) for (const [k, c] of counts) if (c.until <= now()) counts.delete(k);
      const before = running(key);
      const after = before
        ? { ...before, count: before.count + 1 }
        : { count: 1, until: new Date(now().getTime() + seconds * 1000) };
      counts.set(key, after);
      return after;
    },
    read: async (group, who) => running(`${group}:${who}`),
  };
}

export type LimitDoc = { _id: string; group: string; who: string; count: number; until: Date };

/** The same in the database, so that a day's count survives the free server's sleep (SDD 16.2). */
export function savedCounts(limits: Collection<LimitDoc>): CountStore {
  return {
    async add(group, who, seconds) {
      const time = now();
      const isRunning = { $gt: ['$until', time] };
      const until = new Date(time.getTime() + seconds * 1000);
      const add = () =>
        limits.findOneAndUpdate(
          { _id: `${group}:${who}` },
          [
            {
              $set: {
                group,
                who,
                count: { $cond: [isRunning, { $add: ['$count', 1] }, 1] },
                until: { $cond: [isRunning, '$until', until] },
              },
            },
          ],
          { upsert: true, returnDocument: 'after' },
        );
      // Two first requests at once: the database lets one create the count, and the other adds to it.
      const saved = await add().catch((error: { code?: number }) => {
        if (error.code === 11000) return add();
        throw error;
      });
      if (!saved) throw new Error('The count was not saved');
      return saved;
    },
    async read(group, who) {
      return (await limits.findOne({ _id: `${group}:${who}`, until: { $gt: now() } })) ?? undefined;
    },
  };
}

type Who = { readonly address: string; readonly userId?: string | undefined; readonly login?: string | undefined };
type Per = 'caller' | 'address' | 'login';

const HOUR = 3600;
const WRONG: readonly ErrorCode[] = ['BAD_CREDENTIALS', 'CODE_INVALID'];

export type Limiter = ReturnType<typeof createLimiter>;

/** The rate groups of API 8. Minutes are counted in `short`, hours and days in `long`. */
export function createLimiter(short: CountStore, long: CountStore, secret: string) {
  const windows = (group: LimitGroup) =>
    RATE_LIMITS[group].map((w) => ({
      ...w,
      wrongOnly: 'wrongOnly' in w,
      store: w.seconds < HOUR ? short : long,
      name: `${group}/${w.per}`,
    }));
  /** Only a keyed hash is kept, so the counts name neither a person nor an address. */
  const nameOf = (per: Per, { address, userId, login }: Who) => {
    const from = per === 'address' ? `address ${address}` : per === 'login' && login ? `login ${login}` : undefined;
    const plain = from ?? (userId ? `user ${userId}` : `address ${address}`);
    return createHmac('sha256', secret).update(`limits ${plain}`).digest('hex');
  };
  const refuse = (group: LimitGroup, until: Date) => {
    const retryAfter = Math.max(1, Math.ceil((until.getTime() - now().getTime()) / 1000));
    return new ApiError(group === 'demo' ? 'DEMO_LIMIT' : 'RATE_LIMITED', { retryAfter });
  };

  return {
    /** Counts this request, and refuses it when it is over the number. */
    async count(group: LimitGroup, per: readonly Per[], who: Who): Promise<void> {
      for (const w of windows(group)) {
        if (!per.includes(w.per)) continue;
        if (w.wrongOnly) {
          const found = await w.store.read(w.name, nameOf(w.per, who));
          if (found && found.count >= w.max) throw refuse(group, found.until);
        } else {
          const { count, until } = await w.store.add(w.name, nameOf(w.per, who), w.seconds);
          if (count > w.max) throw refuse(group, until);
        }
      }
    },
    /** Some windows count only wrong tries, so a class behind one Wi-Fi is not blocked (SDD 17.1). */
    async wasWrong(group: LimitGroup, code: ErrorCode, who: Who): Promise<void> {
      if (!WRONG.includes(code)) return;
      for (const w of windows(group)) if (w.wrongOnly) await w.store.add(w.name, nameOf(w.per, who), w.seconds);
    },
  };
}
