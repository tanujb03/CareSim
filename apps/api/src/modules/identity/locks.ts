import type { ClientSession } from 'mongodb';
import { now } from '../../clock.ts';
import { ApiError } from '../../http/errors.ts';
import { type CountStore, createWatch, secondsUntil } from '../../http/limits.ts';
import { keyed } from '../../keyed.ts';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;
// SDD 17.1.
const ON_DEVICE = { name: 'lock/device', max: 5, seconds: 15 * MINUTE } as const;
const BY_STRANGERS = { name: 'lock/strangers', max: 20, seconds: DAY } as const;
/** Closed until a trainer's reset. It is saved with the counts, so an ID that does not exist closes in the same way. */
const UNTIL_RESET = new Date('9999-01-01T00:00:00Z');

export type Locks = ReturnType<typeof createLocks>;
type Place = {
  readonly login: string;
  /** Something the caller cannot change to get a new count. For someone signed in, that is the sign-in itself. */
  readonly device: string;
  /** This device has signed in to this login before. */
  readonly isKnown: boolean;
};

/**
 * The locks on guessing a PIN. Each login has a count for each device, and one for all unknown devices together.
 * A known device has only its own, so nobody can lock a trainee out of their own phone.
 */
export function createLocks({ short, long, key }: { short: CountStore; long: CountStore; key: string }) {
  const watch = createWatch(['BAD_CREDENTIALS']);
  const onDevice = ({ login, device }: Place) => keyed(key, 'lock on device', login, device);
  const byStrangers = (login: string) => keyed(key, 'lock by strangers', login);

  return {
    /** Checks a secret: `work` throws BAD_CREDENTIALS when it is wrong. */
    async guard<T>(place: Place, work: () => Promise<T>): Promise<T> {
      const here = onDevice(place);
      const all = byStrangers(place.login);
      const device = {
        key: here,
        max: ON_DEVICE.max,
        read: () => short.read(ON_DEVICE.name, here),
        add: () => {
          const until = new Date(now().getTime() + ON_DEVICE.seconds * 1000);
          return short.add(ON_DEVICE.name, here, ON_DEVICE.seconds, { at: ON_DEVICE.max, until });
        },
        refusal: (until: Date) =>
          new ApiError('SIGN_IN_LOCKED', { details: { until: until.toISOString() }, retryAfter: secondsUntil(until) }),
      };
      const strangers = {
        key: all,
        max: BY_STRANGERS.max,
        read: () => long.read(BY_STRANGERS.name, all),
        add: () => long.add(BY_STRANGERS.name, all, BY_STRANGERS.seconds, { at: BY_STRANGERS.max, until: UNTIL_RESET }),
        // No time to give: only a reset opens it.
        refusal: () => new ApiError('SIGN_IN_LOCKED'),
      };
      const watched = place.isKnown ? [device] : [device, strangers];
      try {
        const result = await watch(watched, work);
        await short.remove(ON_DEVICE.name, here);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'BAD_CREDENTIALS') throw error;
        const left = await Promise.all(watched.map(async ({ max, read }) => max - ((await read())?.count ?? 0)));
        throw new ApiError('BAD_CREDENTIALS', { details: { triesLeft: Math.max(0, Math.min(...left)) } });
      }
    },

    /** After a reset, unknown devices may try again. */
    open: (login: string, session: ClientSession) => long.remove(BY_STRANGERS.name, byStrangers(login), session),
  };
}
