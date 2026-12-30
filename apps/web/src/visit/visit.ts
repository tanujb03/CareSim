import type { AnswerOf, AttemptStart, AttemptView } from '@caresim/contracts';
import type { DeviceKey, Extra, follow, Heard, Sends } from '../api/call.ts';
import { CallFailed } from '../api/call.ts';
import { ASK_AGAIN, codeOf, type Send, willPass } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import type { deviceKeys } from './device-keys.ts';
import type { takeTab } from './one-tab.ts';

/** SDD 9.3. */
export const HEARTBEAT = 15_000;
/** So long can a turn be under way (SDD 9.1). After that it is saved, or it never will be. */
const TURN = 60_000;
/** Another tab that is just closing, such as the same page a moment ago, may take this long before we speak of it. */
const CLOSING_TAB = 400;

type Full = Exclude<AttemptView, { elsewhere: true }>;
/** The visit as this device sees it. What only starting and moving bring is missing after a refresh. */
export type Attempt = Full & Partial<Pick<AttemptStart, 'briefing' | 'opening' | 'scene'>>;
export type Reason = Sends<'attempts.move'>['body']['reason'];
type Said = Omit<Sends<'attempts.turn'>['body'], 'turnId' | 'n'>;

/** Where the visit stands, for this tab. Only "here" holds a word of the conversation (INV-07). */
export type Standing =
  | { readonly at: 'opening' }
  | { readonly at: 'failed'; readonly error: unknown }
  | { readonly at: 'otherTab' }
  /**
   * `movedAt`: it was here, or on its way here, and another device took it. Then the rest is not known.
   * `sameBrowser`: it was in a tab of this browser that is closed.
   */
  | {
      readonly at: 'elsewhere';
      readonly startedAt?: string;
      readonly movedAt?: string;
      readonly sameBrowser?: boolean;
    }
  | { readonly at: 'here'; readonly attempt: Attempt };

type Parts = {
  readonly id: string;
  readonly send: Send;
  readonly follow: typeof follow;
  readonly keys: Pick<typeof deviceKeys, 'of' | 'keep' | 'forget'>;
  readonly takeTab: typeof takeTab;
};
export type Visit = ReturnType<typeof createVisit>;

const isOver = ({ status }: Attempt) => status !== 'active' && status !== 'paused';
/** The visit is not this person's: somebody else has signed in meanwhile, in another tab. */
const isNotTheirs = (error: unknown) => ['NOT_FOUND', 'FORBIDDEN', 'UNAUTHENTICATED'].includes(codeOf(error) ?? '');

/**
 * One visit in one tab: who may act, and what is known of it (SDD 9.3). It is the only place in the browser that holds
 * the conversation, so clearing it here clears it everywhere.
 */
export function createVisit({ id, send, follow, keys, takeTab }: Parts) {
  let standing: Standing = { at: 'opening' };
  const listeners = new Set<() => void>();
  const show = (next: Standing) => {
    standing = next;
    for (const listener of listeners) listener();
  };

  /** Whatever is under way belongs to it. Once it is stopped, no late answer brings anything back. */
  let work = new AbortController();
  let leaveTab: (() => void) | undefined;
  let holdsTab = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Turns that were sent and have no answer yet. */
  let talking = 0;
  /**
   * Until then he may still answer something that this page did not say: it was closed or loaded again in the middle of a
   * turn. So we ask for it more often.
   */
  let answerUntil = 0;
  const nextBeat = () => (Date.now() < answerUntil ? ASK_AGAIN : HEARTBEAT);

  function giveUpTab(): void {
    leaveTab?.();
    leaveTab = undefined;
    holdsTab = false;
  }
  /** Stops everything, and lets another tab act. */
  function stop(): void {
    work.abort();
    work = new AbortController();
    clearTimeout(timer);
    giveUpTab();
  }

  /** Does something as soon as this tab may act. If another one holds the visit, we say so, and open it once that closes. */
  function inOneTab(then: () => Promise<void>): Promise<void> {
    if (holdsTab) return then();
    return new Promise((resolve, reject) => {
      let isLate = false;
      timer = setTimeout(() => {
        isLate = true;
        show({ at: 'otherTab' });
        resolve();
      }, CLOSING_TAB);
      leaveTab = takeTab(id, () => {
        clearTimeout(timer);
        holdsTab = true;
        if (isLate) void load();
        else then().then(resolve, reject);
      });
    });
  }

  /** Clears the conversation at once, from the screen and from memory. */
  function lose(error: unknown): void {
    stop();
    keys.forget(id);
    const at = error instanceof CallFailed && error.details ? Reflect.get(error.details, 'at') : undefined;
    if (typeof at === 'string') show({ at: 'elsewhere', movedAt: at });
    else {
      // It never moved, and the key was wrong all the same. Then we ask what is known.
      show({ at: 'opening' });
      void inOneTab(load);
    }
  }
  function fail(error: unknown): void {
    stop();
    show({ at: 'failed', error });
    if (willPass(error)) timer = setTimeout(() => void inOneTab(load), ASK_AGAIN);
  }

  /** The visit is here. The key goes no further than this. */
  function hold(answer: Full | AttemptStart): void {
    const { deviceKey, deviceNo, ...attempt } = { deviceKey: '', deviceNo: 0, ...answer };
    here(attempt);
    clearTimeout(timer);
    if (!isOver(attempt)) timer = setTimeout(beat, nextBeat());
  }
  function here(attempt: Attempt): void {
    show({ at: 'here', attempt });
    // Nobody can act in it any more, so every tab may show it.
    if (isOver(attempt)) giveUpTab();
  }

  async function load(): Promise<void> {
    const mine = work;
    try {
      const answer = await send('attempts.get', { params: { id } }, { device: keys.of(id), signal: mine.signal });
      if (mine.signal.aborted) return;
      answerUntil = Date.now() + TURN;
      take(answer);
    } catch (error) {
      if (!mine.signal.aborted) fail(error);
    }
  }
  function take(answer: AttemptView): void {
    if ('elsewhere' in answer) {
      // The next tab may look at this page as well: nobody acts from it.
      stop();
      keys.forget(id);
      show({ at: 'elsewhere', startedAt: answer.startedAt, sameBrowser: answer.sameBrowser === true });
    } else hold(answer);
  }
  /** More was saved than this page has heard, because an answer was lost. Without a network the page stays as it is. */
  async function catchUp(): Promise<void> {
    const mine = work;
    const answer = await send('attempts.get', { params: { id } }, { device: keys.of(id), signal: mine.signal });
    if (mine.signal.aborted || standing.at !== 'here') return;
    // Meanwhile the page may have heard of a newer turn by itself.
    if ('elsewhere' in answer) take(answer);
    else if (answer.n >= standing.attempt.n) {
      answerUntil = 0;
      hold({ ...standing.attempt, ...answer });
    }
  }

  /** Every call that only the active device may make. DEVICE_MOVED ends the visit here, whoever hears it first. */
  async function asActive(call: (extra: Extra & { device: DeviceKey | undefined }) => Promise<void>): Promise<void> {
    const mine = work;
    try {
      await call({ device: keys.of(id), signal: mine.signal });
    } catch (error) {
      if (mine.signal.aborted) return;
      if (codeOf(error) === 'DEVICE_MOVED') return lose(error);
      if (isNotTheirs(error)) return fail(error);
      throw error;
    }
  }

  const change = (to: Partial<Attempt>) => {
    if (standing.at === 'here') here({ ...standing.attempt, ...to });
  };

  /** Asks whether the visit is still here: every 15 seconds, and at once when somebody looks at the page again. */
  function beat(): void {
    if (standing.at !== 'here' || isOver(standing.attempt)) return;
    const mine = work;
    clearTimeout(timer);
    timer = setTimeout(beat, nextBeat());
    const body = { visible: document.visibilityState === 'visible' };
    asActive(async (extra) => {
      const { status, n } = await send('attempts.heartbeat', { params: { id }, body }, extra);
      if (mine.signal.aborted || standing.at !== 'here') return;
      // With a lower number this answer is older than what a turn has said since, and counts for nothing.
      if (n > standing.attempt.n && talking === 0) await catchUp();
      else if (n === standing.attempt.n && standing.attempt.status !== status) change({ status });
    }).catch((error) => {
      // No connection. "online" can come a moment too early, or never, so we do not wait for the next heartbeat.
      if (mine.signal.aborted || !willPass(error)) return;
      clearTimeout(timer);
      timer = setTimeout(beat, ASK_AGAIN);
    });
  }

  return {
    now: () => standing,
    listen(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Begins, and gives what ends it. */
    open(): () => void {
      const look = () => {
        if (document.visibilityState === 'visible') beat();
      };
      // Brought back by the browser as it was left. Meanwhile another tab may have had the visit, or another person this one.
      const comeBack = ({ persisted }: PageTransitionEvent) => {
        if (!persisted) return look();
        stop();
        show({ at: 'opening' });
        void inOneTab(load);
      };
      document.addEventListener('visibilitychange', look);
      window.addEventListener('pageshow', comeBack);
      window.addEventListener('online', look);
      show({ at: 'opening' });
      void inOneTab(load);
      return () => {
        document.removeEventListener('visibilitychange', look);
        window.removeEventListener('pageshow', comeBack);
        window.removeEventListener('online', look);
        stop();
        standing = { at: 'opening' };
      };
    },
    tryAgain(): void {
      stop();
      void inOneTab(load);
    },

    /** "Bring it here", with the PIN or password again. Throws if that was refused. */
    async move(body: { secret: string; reason: Reason }): Promise<void> {
      // The other tab first: only one of two that ask at the same moment may get as far as the server.
      await inOneTab(async () => {
        const mine = work;
        let started: AnswerOf<'attempts.move'>;
        try {
          started = await send('attempts.move', { params: { id }, body }, { signal: mine.signal });
        } catch (error) {
          if (mine.signal.aborted) return;
          // Another device was faster, and has it now.
          if (codeOf(error) === 'DEVICE_MOVED') return lose(error);
          // It has ended meanwhile, so everybody may see it.
          if (codeOf(error) === 'INVALID_STATE') return load();
          stop();
          throw error;
        }
        // Somebody has left the page: the next one asks again, and gets the same key.
        if (mine.signal.aborted) return;
        keys.keep(id, started);
        answerUntil = Date.now() + TURN;
        hold(started);
      });
    },

    /** Says or does something in the visit. `hear` gets each event as it comes. */
    async say(said: Said, hear: (heard: Heard<'attempts.turn'>) => void = () => {}): Promise<void> {
      if (standing.at !== 'here') return;
      const mine = work;
      const { n, cue, mood } = standing.attempt;
      const body = { turnId: newId(), n, ...said };
      const talk = (extra: Extra) =>
        follow('attempts.turn', { params: { id }, body }, extra, (heard) => {
          if (mine.signal.aborted || standing.at !== 'here') return;
          const { turns, status } = standing.attempt;
          if (heard.event === 'cue') change({ cue: heard.data.cue, mood: heard.data.mood });
          if (heard.event === 'reply') {
            const { turn, closed, ended } = heard.data;
            const end = { status: closed ? ('completed' as const) : status, ...(ended ? { endedAs: ended } : {}) };
            change({ turns: [...turns.filter(({ turnId }) => turnId !== turn.turnId), turn], n: turn.n, ...end });
          }
          hear(heard);
        });
      talking += 1;
      try {
        await asActive(talk).finally(() => {
          talking -= 1;
        });
      } catch (error) {
        // His body goes back to how it was (SDD 9.1). Then we ask: the visit may have moved, or the turn is saved after all.
        change({ cue, mood });
        if (codeOf(error) === 'TURN_IN_PROGRESS') answerUntil = Date.now() + TURN;
        beat();
        throw error;
      }
    },
  };
}
