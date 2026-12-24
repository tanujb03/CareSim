import type { ClientSession, Db, MongoClient } from 'mongodb';
import { now } from '../../clock.ts';
import type { JobDoc } from '../../data/collections.ts';
import { system, together } from '../../data/repository.ts';
import type { Log } from '../../http/log.ts';
import { newId } from '../../ids.ts';

const SECOND = 1000;
/** After the first try, the second and so on. After the fifth try the job has failed. */
const WAITS = [10 * SECOND, 30 * SECOND, 120 * SECOND, 600 * SECOND];
const MAX_TRIES = WAITS.length + 1;
/** Longer than any job takes. If the server stops in the middle, the job is free again after this. */
const LOCK = 300 * SECOND;
/** The longest the worker rests. It is told about new jobs, so this only finds what another server left. */
const REST = 60 * SECOND;

/**
 * Does the slow work, and gives back what is to be saved. The saving and "done" are one transaction, so the
 * effect happens once, even if the work itself ran more often. A job runs for the person who caused it:
 * `by` is their session, and the only way to a scope.
 */
export type JobWork = (job: Pick<JobDoc, 'payload' | 'by'>) => Promise<(session: ClientSession) => Promise<void>>;
export type JobKinds = Readonly<Record<string, JobWork>>;

type Parts = { readonly client: MongoClient; readonly db: Db; readonly kinds: JobKinds; readonly log: Log };
type NewJob = Pick<JobDoc, '_id' | 'kind' | 'payload' | 'by'> & { readonly runAt?: Date };
type Locked = JobDoc & { readonly lock: NonNullable<JobDoc['lock']> };

export function createJobs({ client, db, kinds, log }: Parts) {
  const jobs = system(db, 'jobs');
  const known = { $in: Object.keys(kinds) };
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let again = false;
  let stopped = true;
  let stopping = false;

  /** Takes the job that has waited longest, so after a sleep the overdue ones come first. */
  async function claim(): Promise<Locked | undefined> {
    const time = now();
    const left = { kind: known, status: 'running', 'lock.until': { $lte: time } } as const;
    // Every try stopped the server: it must not go on for ever.
    await jobs.updateMany(
      { ...left, tries: { $gte: MAX_TRIES } },
      { $set: { status: 'failed' }, $unset: { lock: '' } },
    );
    const lock = { token: newId(), until: new Date(time.getTime() + LOCK) };
    const job = await jobs.findOneAndUpdate(
      { $or: [{ kind: known, status: 'waiting', runAt: { $lte: time } }, left] },
      { $set: { status: 'running', lock }, $inc: { tries: 1 } },
      { sort: { runAt: 1 }, returnDocument: 'after' },
    );
    return job ? { ...job, lock } : undefined;
  }

  async function work(job: Locked): Promise<void> {
    const mine = { _id: job._id, 'lock.token': job.lock.token };
    try {
      const save = await kinds[job.kind]?.(job);
      await together(client, async (session) => {
        const done = { $set: { status: 'done' }, $unset: { lock: '' } } as const;
        const { matchedCount } = await jobs.updateOne(mine, done, { session });
        // The lock ran out and someone else has the job now. Theirs counts.
        if (matchedCount === 1) await save?.(session);
      });
    } catch (error) {
      log.broke({ job: job.kind }, error);
      const wait = WAITS[job.tries - 1];
      const next: Partial<JobDoc> =
        wait === undefined ? { status: 'failed' } : { status: 'waiting', runAt: new Date(now().getTime() + wait) };
      await jobs.updateOne(mine, { $set: next, $unset: { lock: '' } });
    }
  }

  /** Does everything that is due, one after another. When the server stops, the rest stays for the next start. */
  async function runDue(): Promise<void> {
    while (!stopping) {
      const job = await claim();
      if (!job) return;
      await work(job);
    }
  }

  async function round(): Promise<void> {
    try {
      do {
        again = false;
        await runDue();
      } while (again && !stopped);
    } catch (error) {
      log.broke({ job: 'worker' }, error); // The database is away. The next round tries again.
    }
    running = undefined;
    if (stopped) return;
    const next = await jobs.findOne({ kind: known, status: 'waiting' }, { sort: { runAt: 1 } }).catch(() => null);
    const rest = next ? next.runAt.getTime() - now().getTime() : REST;
    if (!stopped && !running) timer = setTimeout(wake, Math.min(Math.max(rest, SECOND), REST));
  }

  function wake(): void {
    if (stopped) return;
    clearTimeout(timer);
    again = true;
    running ??= round();
  }

  return {
    runDue,
    /** The same ID twice is one job. In a transaction, the job exists only if the change that needs it does. */
    async add({ _id, kind, payload, by, runAt }: NewJob, { session }: { session?: ClientSession } = {}): Promise<void> {
      if (!(kind in kinds)) throw new Error(`No work is known for the job "${kind}"`);
      const job = { kind, payload, status: 'waiting', runAt: runAt ?? now(), tries: 0, ...(by ? { by } : {}) } as const;
      await jobs.updateOne({ _id }, { $setOnInsert: job }, { upsert: true, ...(session ? { session } : {}) });
    },
    /** Call after the transaction that added a job, so it need not wait for the next round. */
    wake,
    start(): void {
      stopped = false;
      stopping = false;
      wake();
    },
    /** Lets the job in progress finish. */
    async stop(): Promise<void> {
      stopped = true;
      stopping = true;
      clearTimeout(timer);
      await running;
    },
  };
}
export type Jobs = ReturnType<typeof createJobs>;
