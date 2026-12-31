import { createHmac } from 'node:crypto';
import { type ErrorCode, type LimitGroup, RATE_LIMITS } from '@caresim/contracts';
import type { ClientSession, Collection } from 'mongodb';
import { now } from '../clock.ts';
import { ApiError } from './errors.ts';

export type Count = { readonly count: number; readonly until: Date };
/** At this count, the end moves to `until`. So a lock lasts its full time, whenever the first wrong try was. */
type Lock = { readonly at: number; readonly until: Date };

/** Counts for a time that starts with the first request. */
export type CountStore = {
  add(group: string, who: string, seconds: number, lock?: Lock): Promise<Count>;
  read(group: string, who: string): Promise<Count | undefined>;
  /** With `session`, together with the other changes of a transaction. */
  remove(group: string, who: string, session?: ClientSession): Promise<void>;
};

const SWEEP_AT = 10_000;

export function memoryCounts(): CountStore {
  const counts = new Map<string, Count>();
  const running = (key: string) => {
    const found = counts.get(key);
    return found && found.until > now() ? found : undefined;
  };
  return {
    async add(group, who, seconds, lock) {
      const key = `${group}:${who}`;
      // Old counts are dropped only when there are many, so memory stays small without a timer.
      if (counts.size >= SWEEP_AT) for (const [k, c] of counts) if (c.until <= now()) counts.delete(k);
      const before = running(key);
      const count = (before?.count ?? 0) + 1;
      const until = before?.until ?? new Date(now().getTime() + seconds * 1000);
      const after = { count, until: lock && count === lock.at ? lock.until : until };
      counts.set(key, after);
      return after;
    },
    read: async (group, who) => running(`${group}:${who}`),
    remove: async (group, who) => void counts.delete(`${group}:${who}`),
  };
}

export type LimitDoc = { _id: string; group: string; who: string; count: number; until: Date };

/** The same in the database, so that a day's count survives the free server's sleep (SDD 16.2). */
export function savedCounts(limits: Collection<LimitDoc>): CountStore {
  return {
    async add(group, who, seconds, lock) {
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
            ...(lock ? [{ $set: { until: { $cond: [{ $eq: ['$count', lock.at] }, lock.until, '$until'] } } }] : []),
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
    async remove(group, who, session) {
      await limits.deleteOne({ _id: `${group}:${who}` }, session ? { session } : {});
    },
  };
}

/** One count of wrong tries. */
type Watched = {
  readonly key: string;
  readonly max: number;
  read(): Promise<Count | undefined>;
  /** One more was wrong. */
  add(): Promise<unknown>;
  /** What someone hears when the number is reached. */
  refusal(until: Date): ApiError;
};
export const secondsUntil = (until: Date) => Math.max(1, Math.ceil((until.getTime() - now().getTime()) / 1000));

/**
 * Lets someone try, unless too many tries before were wrong. Tries still in progress count as possibly wrong:
 * otherwise a hundred sent at once would all get through.
 */
export function createWatch(wrong: readonly ErrorCode[]) {
  const trying = new Map<string, number>();
  return async function watch<T>(watched: readonly Watched[], work: () => Promise<T>): Promise<T> {
    // How many are in progress, this one included. Taken before anything is waited for: a try that finishes while the
    // saved count is being read is then counted twice at worst, and never missed.
    const asked = watched.map((one) => {
      const inProgress = (trying.get(one.key) ?? 0) + 1;
      trying.set(one.key, inProgress);
      return { ...one, inProgress };
    });
    try {
      for (const { inProgress, max, read, refusal } of asked) {
        const before = await read();
        if (before && before.count >= max) throw refusal(before.until);
        // Room comes back as soon as the others are answered.
        if ((before?.count ?? 0) + inProgress > max) throw new ApiError('RATE_LIMITED', { retryAfter: 1 });
      }
      return await work();
    } catch (error) {
      if (error instanceof ApiError && wrong.includes(error.code)) for (const { add } of watched) await add();
      throw error;
    } finally {
      for (const { key } of watched) {
        const left = (trying.get(key) ?? 1) - 1;
        if (left > 0) trying.set(key, left);
        else trying.delete(key);
      }
    }
  };
}

type Who = {
  readonly address: string;
  readonly userId?: string | undefined;
  readonly login?: string | undefined;
  /**
   * Only for a device that has signed in to this login before, or is signed in now. It is then counted by itself, so that nothing a
   * stranger does, not even on the same Wi-Fi, can keep a trainee out of their own phone (SDD 17.1).
   */
  readonly ownDevice?: string | undefined;
};
type Per = 'caller' | 'address' | 'login';

const HOUR = 3600;
const WRONG: readonly ErrorCode[] = ['BAD_CREDENTIALS', 'CODE_INVALID'];

/**
 * One home or phone line usually has a whole range of IPv6 addresses to choose from: all with the same first half.
 * So that half is what counts as one address.
 */
export function networkOf(address: string): string {
  const inside = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1]; // An IPv4 address, written as IPv6.
  if (inside || !address.includes(':')) return inside ?? address;
  const [left = '', right] = address.toLowerCase().split('::');
  const groups = (part: string | undefined) => (part ? part.split(':') : []);
  const [first, last] = [groups(left), groups(right)];
  const all = [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return all
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}

export type Limiter = ReturnType<typeof createLimiter>;

/** The rate groups of API 8. Minutes are counted in `short`, hours and days in `long`. */
export function createLimiter(short: CountStore, long: CountStore, secret: string) {
  const watch = createWatch(WRONG);
  const windows = (group: LimitGroup) =>
    RATE_LIMITS[group].map((w) => ({
      ...w,
      wrongOnly: 'wrongOnly' in w,
      store: w.seconds < HOUR ? short : long,
      name: `${group}/${w.per}`,
    }));
  /** Only a keyed hash is kept, so the counts name neither a person nor an address. */
  const nameOf = (per: Per, { address, userId, login, ownDevice }: Who) => {
    const ofLogin = login && (ownDevice ? `login ${login} on ${ownDevice}` : `login ${login}`);
    const from = per === 'address' ? `address ${networkOf(address)}` : per === 'login' ? ofLogin : undefined;
    const plain = from ?? (userId ? `user ${userId}` : `address ${networkOf(address)}`);
    return createHmac('sha256', secret).update(`limits ${plain}`).digest('hex');
  };
  const refuse = (group: LimitGroup, until: Date) =>
    new ApiError(group === 'demo' ? 'DEMO_LIMIT' : 'RATE_LIMITED', { retryAfter: secondsUntil(until) });

  return {
    /** Counts this request, and refuses it when it is over the number. `what`: counted by itself, to the same number. */
    async count(group: LimitGroup, per: readonly Per[], who: Who, what?: string): Promise<void> {
      for (const w of windows(group)) {
        if (w.wrongOnly || !per.includes(w.per)) continue;
        const { count, until } = await w.store.add(what ? `${w.name}/${what}` : w.name, nameOf(w.per, who), w.seconds);
        if (count > w.max) throw refuse(group, until);
      }
    },
    /** Does the work. Some windows count only wrong tries, so a class behind one Wi-Fi is not blocked (SDD 17.1). */
    async tryOut<T>(group: LimitGroup, who: Who, work: () => Promise<T>): Promise<T> {
      const watched = windows(group)
        .filter((w) => w.wrongOnly && !who.ownDevice)
        .map(({ name, per, max, seconds, store }) => {
          const by = nameOf(per, who);
          return {
            key: `${name}:${by}`,
            max,
            read: () => store.read(name, by),
            add: () => store.add(name, by, seconds),
            refusal: (until: Date) => refuse(group, until),
          };
        });
      return watch(watched, work);
    },
  };
}
