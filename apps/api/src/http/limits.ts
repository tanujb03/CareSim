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
  const trying = new Map<string, number>();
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
        if (w.wrongOnly || !per.includes(w.per)) continue;
        const { count, until } = await w.store.add(w.name, nameOf(w.per, who), w.seconds);
        if (count > w.max) throw refuse(group, until);
      }
    },
    /**
     * Does the work. Some windows count only wrong tries, so a class behind one Wi-Fi is not blocked (SDD 17.1).
     * Tries still in progress count as possibly wrong: otherwise a hundred sent at once would all get through.
     */
    async tryOut<T>(group: LimitGroup, who: Who, work: () => Promise<T>): Promise<T> {
      const watched = windows(group)
        .filter((w) => w.wrongOnly)
        .map((w) => ({ ...w, who: nameOf(w.per, who), key: `${w.name}:${nameOf(w.per, who)}` }));
      for (const { key } of watched) trying.set(key, (trying.get(key) ?? 0) + 1);
      try {
        for (const w of watched) {
          const wrong = await w.store.read(w.name, w.who);
          if (wrong && wrong.count >= w.max) throw refuse(group, wrong.until);
          // Room comes back as soon as the others are answered.
          if ((wrong?.count ?? 0) + (trying.get(w.key) ?? 0) > w.max) throw refuse(group, now());
        }
        return await work();
      } catch (error) {
        if (error instanceof ApiError && WRONG.includes(error.code))
          for (const w of watched) await w.store.add(w.name, w.who, w.seconds);
        throw error;
      } finally {
        for (const { key } of watched) {
          const left = (trying.get(key) ?? 1) - 1;
          if (left > 0) trying.set(key, left);
          else trying.delete(key);
        }
      }
    },
  };
}
