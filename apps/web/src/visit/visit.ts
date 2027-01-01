import type { AnswerOf, AttemptStart, AttemptView } from '@caresim/contracts';
import type { DeviceKey, Extra, follow, Heard, Sends } from '../api/call.ts';
import { CallFailed } from '../api/call.ts';
import { ASK_AGAIN, codeOf, type Send, willPass } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import type { deviceKeys } from './device-keys.ts';
import type { takeTab } from './one-tab.ts';
import { waitFor } from './wait-for.ts';

/** SDD 9.3. */
export const HEARTBEAT = 15_000;
/** So long can a turn be under way (SDD 9.1). After that it is saved, or it never will be. */
const TURN = 60_000;
/** Another tab that is just closing, such as the same page a moment ago, may take this long before we speak of it. */
const CLOSING_TAB = 400;

type Full = Exclude<AttemptView, { elsewhere: true }>;
/** The visit as this device sees it. */
export type Attempt = Full;
export type Reason = Sends<'attempts.move'>['body']['reason'];
export type Said = Omit<Sends<'attempts.turn'>['body'], 'turnId' | 'n'>;
/** Why his answer does not come yet. In each case the words are kept here and sent again by themselves. */
export type Trouble = 'noConnection' | 'cannotSave' | 'aiFails' | 'usedUp';
/** What was said, for as long as it is not saved. */
export type Saying = { readonly said: Said; readonly trouble?: Trouble };
export type Here = {
  readonly at: 'here';
  readonly attempt: Attempt;
  readonly saying?: Saying | undefined;
  /** Words that cannot be said any more as they were: they belong to the person again. `error`: why. */
  readonly back?: { readonly text: string; readonly error?: unknown } | undefined;
  /** They want a break. It begins on the page at once, also while the server cannot be told yet. */
  readonly resting?: boolean | undefined;
};
/** Is there a break? After 30 quiet minutes the visit pauses by itself (SDD 5.3). `false`: they are on their way back. */
export const isResting = ({ attempt, resting }: Here): boolean => resting ?? attempt.status === 'paused';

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
  | Here;

type Parts = {
  readonly id: string;
  readonly send: Send;
  readonly follow: typeof follow;
  readonly keys: Omit<typeof deviceKeys, 'forgetAll'>;
  readonly takeTab: typeof takeTab;
};
type Hear = (heard: Heard<'attempts.turn'>) => void;
export type Visit = ReturnType<typeof createVisit>;

/** The same turn again after 2, 4, and then every 8 seconds (SDD 19). */
const AGAIN = [2000, 4000, 8000];
/** An AI service at its limit needs longer, and every try costs one of its calls. */
const BUSY_AGAIN = [5000, 10_000, 20_000, 30_000];
/** Whether he is still at it, or whether a break may begin. */
const LOOK_AGAIN = 2000;
const nth = (waits: readonly number[], n: number): number => waits[Math.min(n, waits.length - 1)] ?? LOOK_AGAIN;

/** What may pass, and how long until it is worth another try. Nothing: the words go back to the person. */
function troubleOf(error: unknown, failures: number): { trouble?: Trouble; wait: number } | undefined {
  const code = codeOf(error);
  const told = error instanceof CallFailed && error.opensAt ? error.opensAt.getTime() - Date.now() : 0;
  if (code === 'UNREACHABLE') return { trouble: 'noConnection', wait: nth(AGAIN, failures) };
  if (code === 'DB_UNAVAILABLE') return { trouble: 'cannotSave', wait: nth(AGAIN, failures) };
  if (code === 'AI_BUSY') {
    const isUsedUp = error instanceof CallFailed && error.details && Reflect.get(error.details, 'usedUp') === true;
    return { trouble: isUsedUp ? 'usedUp' : 'aiFails', wait: Math.max(told, nth(BUSY_AGAIN, failures)) };
  }
  // A second movement too soon, or many people behind one address. Nobody is told off: it only takes a moment longer.
  if (code === 'RATE_LIMITED') return { wait: Math.max(told, 1000) };
  // "Retry: once" (API 7.2).
  if (code === 'INTERNAL' && failures === 0) return { wait: LOOK_AGAIN };
  return undefined;
}

export const isOver = ({ status }: Pick<Attempt, 'status'>): boolean => status !== 'active' && status !== 'paused';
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
  /** A movement that is on its way, and the words that were said meanwhile. They come after it. */
  let moving: Promise<unknown> | undefined;
  let next: Said | undefined;
  /**
   * Until then he may still answer something that this page did not say: it was closed or loaded again in the middle of a
   * turn. So we ask for it more often.
   */
  let answerUntil = 0;
  let pausing: Promise<void> | undefined;
  /** Ends the wait before the same words are sent again. */
  let hurry = new AbortController();
  const nextBeat = () => (Date.now() < answerUntil ? ASK_AGAIN : HEARTBEAT);

  function giveUpTab(): void {
    leaveTab?.();
    leaveTab = undefined;
    holdsTab = false;
  }
  /** Whatever is under way counts for nothing any more. */
  function drop(): void {
    work.abort();
    work = new AbortController();
    next = undefined;
    clearTimeout(timer);
  }
  /** Stops everything, and lets another tab act. */
  function stop(): void {
    drop();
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
    show({ ...(standing.at === 'here' ? standing : {}), at: 'here', attempt });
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
    } else {
      hold(answer);
      if (talking === 0) goOnSaying(answer);
    }
  }
  /** More was saved than this page has heard, because an answer was lost. Without a network the page stays as it is. */
  async function catchUp(): Promise<void> {
    const mine = work;
    const answer = await send('attempts.get', { params: { id } }, { device: keys.of(id), signal: mine.signal });
    if (mine.signal.aborted || standing.at !== 'here') return;
    // Meanwhile the page may have heard of a newer turn by itself.
    if ('elsewhere' in answer) take(answer);
    else if (answer.n >= standing.attempt.n) {
      if (answer.n > standing.attempt.n) answerUntil = 0;
      hold(answer);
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
  const mark = (to: Pick<Here, 'saying' | 'resting' | 'back'>) => {
    if (standing.at === 'here') show({ ...standing, ...to });
  };
  /** Words that wait for a movement stand on the page, and not the movement. */
  const showSaying = (said: Said | undefined, trouble?: Trouble) => {
    const shown = next ?? said;
    mark({ saying: shown && { said: shown, ...(trouble ? { trouble } : {}) } });
  };
  const nIs = () => (standing.at === 'here' ? standing.attempt.n : undefined);

  /** Sends one turn once, and shows what comes back. */
  async function sendTurn(body: Sends<'attempts.turn'>['body'], hear: Hear): Promise<void> {
    if (standing.at !== 'here') return;
    const mine = work;
    const { cue, description, mood } = standing.attempt;
    try {
      await asActive((extra) =>
        follow('attempts.turn', { params: { id }, body }, extra, (heard) => {
          if (mine.signal.aborted || standing.at !== 'here') return;
          const { turns, status } = standing.attempt;
          if (heard.event === 'cue') change(heard.data);
          if (heard.event === 'reply') {
            const { turn, closed, ended, safetyStop } = heard.data;
            const over = safetyStop ? ('stopped' as const) : ('completed' as const);
            const end = { status: closed ? over : status, ...(ended ? { endedAs: ended } : {}) };
            // Without a new one there is none: what helped before the turn says nothing about now.
            const { nudge: _, hint: __, ...before } = standing.attempt;
            const { nudge, hint } = turn;
            const helps = { ...(nudge ? { nudge } : {}), ...(hint === undefined ? {} : { hint }) };
            const all = [...turns.filter(({ turnId }) => turnId !== turn.turnId), turn];
            const spokenTurns = before.spokenTurns + (turn.body ? 0 : 1);
            showSaying(undefined);
            here({ ...before, ...helps, spokenTurns, turns: all, n: turn.n, ...end });
            if (closed && ended) void hearEnding();
          }
          hear(heard);
        }),
      );
    } catch (error) {
      // His body goes back to how it was (SDD 9.1).
      change({ cue, description, mood });
      throw error;
    }
  }

  /**
   * "Connection lost: asks for the saved turn; if it was never saved, sends it again with the same ID" (Screens,
   * PracticeThinking). Gives "saved" once the page has it, "working" while he is still at it, and else "unknown".
   */
  async function askFor(turnId: string): Promise<'saved' | 'working' | 'unknown'> {
    const mine = work;
    try {
      await asActive(async (extra) => {
        await send('attempts.savedTurn', { params: { id, turnId } }, extra).catch((error) => {
          // This turn, and not the visit.
          if (codeOf(error) === 'NOT_FOUND') throw new Error('No such turn');
          throw error;
        });
      });
      if (mine.signal.aborted) return 'unknown';
      await catchUp();
      return 'saved';
    } catch (error) {
      return codeOf(error) === 'TURN_IN_PROGRESS' ? 'working' : 'unknown';
    }
  }

  /** Whatever became of a turn, the server may have it all the same, or still be at it. Gives false if it never got it. */
  async function isSaved(turnId: string, said: Said): Promise<boolean> {
    const mine = work;
    while (!mine.signal.aborted) {
      const found = await askFor(turnId);
      if (found === 'saved' || hasTurn(turnId)) return true;
      if (found === 'unknown') return false;
      showSaying(said);
      await waitFor(LOOK_AGAIN, { signal: mine.signal });
    }
    return false;
  }
  const hasTurn = (turnId: string) =>
    standing.at === 'here' && standing.attempt.turns.some((turn) => turn.turnId === turnId);
  /** During a break nothing is said for them. */
  async function afterBreak(): Promise<void> {
    const mine = work;
    while (standing.at === 'here' && isResting(standing) && !mine.signal.aborted)
      await waitFor(LOOK_AGAIN, { signal: mine.signal });
  }

  /**
   * The same turn with the same ID, until it is saved or until it cannot be said any more. Then it throws why.
   * `isAgain`: it was sent before this page was opened.
   */
  async function sayUntilSaved(turnId: string, n: number, said: Said, hear: Hear, isAgain: boolean): Promise<void> {
    const mine = work;
    if (isAgain) {
      if (await isSaved(turnId, said)) return;
      await afterBreak();
    }
    for (let failures = 0; !mine.signal.aborted; failures++) {
      try {
        return await sendTurn({ turnId, n, ...said }, hear);
      } catch (error) {
        if (mine.signal.aborted) return;
        const code = codeOf(error);
        const passes = troubleOf(error, failures);
        if (passes) {
          showSaying(said, passes.trouble);
          await waitFor(passes.wait, {
            ...{ signal: mine.signal, hurry: hurry.signal },
            orOnline: code === 'UNREACHABLE',
          });
          hurry = new AbortController();
        } else if (code === 'INVALID_STATE' && isPausedIn(error)) {
          // They have just begun a break, and that was faster than this turn: it waits for them. Otherwise nobody said
          // anything for 30 minutes. "The page resumes, then sends the same turnId again" (API 5).
          if (standing.at === 'here' && standing.resting) await afterBreak();
          else await resumed();
          continue;
        } else if (code === 'INTERNAL') {
          // It may be saved all the same. Only what is not saved goes back to the person.
          if (await isSaved(turnId, said)) return;
          throw error;
        } else if (code !== 'TURN_IN_PROGRESS' && code !== 'TURN_LOST' && code !== 'TURN_OUT_OF_ORDER') throw error;
        if (await isSaved(turnId, said)) return;
        if (passes) {
          await afterBreak();
          continue;
        }
        // Something else was saved meanwhile, or is under way: what a closed tab said. Then this is no answer to it.
        if (code === 'TURN_IN_PROGRESS') answerUntil = Date.now() + TURN;
        await catchUp().catch(() => undefined);
        if (mine.signal.aborted || hasTurn(turnId)) return;
        if (code !== 'TURN_LOST' || nIs() !== n) throw error;
      }
    }
  }

  /** One thing at a time. The words are kept beside the key until they are saved, also if this page goes away. */
  async function sayIt(turnId: string, n: number, said: Said, hear: Hear, isAgain = false): Promise<void> {
    const mine = work;
    const { text } = said;
    talking += 1;
    if (text !== undefined) keys.keepUnsaved(id, { turnId, n, text });
    showSaying(said);
    if (text !== undefined) mark({ back: undefined });
    try {
      await sayUntilSaved(turnId, n, said, hear, isAgain);
      if (text !== undefined && !mine.signal.aborted) keys.dropUnsaved(id);
    } catch (error) {
      if (text === undefined) throw error;
      // The visit was left, moved or ended meanwhile, and that has already settled what becomes of the words.
      if (mine.signal.aborted || standing.at !== 'here') return;
      keys.keepUnsaved(id, { turnId, n, text, isBack: true });
      mark({ back: { text, error } });
    } finally {
      talking -= 1;
      if (!mine.signal.aborted) {
        showSaying(undefined);
        // Somebody may have taken the visit while nobody was listening.
        if (standing.at === 'here' && !isOver(standing.attempt)) beat();
      }
    }
  }
  /** What was said before this page was opened, and is perhaps not saved. */
  function goOnSaying({ turns, status, n }: Attempt): void {
    const unsaved = keys.unsavedOf(id);
    if (!unsaved) return;
    const { turnId, text, isBack, isNew } = unsaved;
    if (turns.some((turn) => turn.turnId === turnId) || isOver({ status })) keys.dropUnsaved(id);
    else if (isBack) mark({ back: { text } });
    else void sayIt(turnId, isNew ? n : unsaved.n, { text, input: 'text' }, () => {}, true);
  }
  const isPausedIn = (error: unknown) =>
    error instanceof CallFailed && error.details !== undefined && Reflect.get(error.details, 'status') === 'paused';

  /** Asks again and again until the server knows it, or `isWanted` says that nobody wants it any more. */
  async function untilDone(isWanted: () => boolean, ask: () => Promise<Full | undefined>): Promise<void> {
    const mine = work;
    for (let failures = 0; isWanted() && !mine.signal.aborted; failures++) {
      try {
        const answer = await ask();
        if (!mine.signal.aborted && answer) here({ ...answer });
        return;
      } catch (error) {
        if (mine.signal.aborted) return;
        // While he answers, "the button simply waits" (SDD 9.1).
        const passes = codeOf(error) === 'TURN_IN_PROGRESS' ? { wait: LOOK_AGAIN } : troubleOf(error, failures);
        if (!passes) {
          await catchUp().catch(() => undefined);
          return;
        }
        await waitFor(passes.wait, { signal: mine.signal, orOnline: codeOf(error) === 'UNREACHABLE' });
      }
    }
  }
  const step = async (name: 'attempts.pause' | 'attempts.resume'): Promise<Full | undefined> => {
    let answer: AttemptView | undefined;
    await asActive(async (extra) => {
      answer =
        name === 'attempts.pause'
          ? await send(name, { params: { id }, body: { break: true } }, extra)
          : await send(name, { params: { id } }, extra);
    });
    return answer && !('elsewhere' in answer) ? answer : undefined;
  };
  /** The answer to a turn says that the visit has an ending, and not yet the sentence of it. */
  const hearEnding = () =>
    untilDone(
      () => standing.at === 'here' && standing.attempt.ending === undefined,
      async () => {
        await catchUp();
        return undefined;
      },
    );
  const resumed = () =>
    untilDone(
      () => standing.at === 'here',
      () => step('attempts.resume'),
    );

  /** It is over, and nothing is under way any more. What was not saved is not wanted any more either. */
  function close(attempt: Attempt): void {
    stop();
    keys.dropUnsaved(id);
    show({ at: 'here', attempt });
  }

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

    /**
     * Says or does something in the visit, and comes back when it is saved. What may pass is tried again by itself, and
     * `saying` says why it takes so long. Words that cannot be said any more stand in `back`. A movement then throws.
     * `hear` gets each event as it comes.
     */
    async say(said: Said, hear: Hear = () => {}): Promise<void> {
      if (standing.at !== 'here') return;
      const turnId = newId();
      if (talking === 0) {
        const saying = sayIt(turnId, standing.attempt.n, said, hear);
        moving = said.text === undefined ? saying : undefined;
        return saying;
      }
      // Words after a movement that is not saved yet. They are safe at once, and are said after it.
      if (said.text === undefined || !moving || next) return;
      const mine = work;
      next = said;
      keys.keepUnsaved(id, { turnId, n: standing.attempt.n, text: said.text, isNew: true });
      showSaying(said);
      await moving.catch(() => undefined);
      if (mine.signal.aborted) return;
      next = undefined;
      const n = nIs();
      if (n !== undefined) await sayIt(turnId, n, said, hear);
    },
    /** The person has thrown away the words that came back. */
    dropBack(): void {
      if (standing.at !== 'here' || !standing.back) return;
      keys.dropUnsaved(id);
      mark({ back: undefined });
    },

    /** They do not want to wait for the next try. */
    tryNow(): void {
      hurry.abort();
    },

    /** A break begins on the page at once, whatever is under way. The server is told as soon as it can be. */
    async rest(): Promise<void> {
      if (standing.at !== 'here' || standing.resting || isOver(standing.attempt)) return;
      mark({ resting: true });
      pausing = untilDone(
        () => standing.at === 'here' && standing.resting === true && standing.attempt.status === 'active',
        () => step('attempts.pause'),
      );
      await pausing;
    },
    /**
     * "A real person needs help now". Nothing is waited for, and it is asked again until the server has stopped the visit.
     * The page with the number to call does not wait for this, and going on to another page does not end it.
     */
    async stopForHelp(): Promise<void> {
      if (standing.at !== 'here' || isOver(standing.attempt)) return;
      // From here on nothing is said for them, and no pause is asked for.
      drop();
      show({ at: 'here', attempt: standing.attempt });
      const mine = work;
      const device = keys.of(id);
      const body = { break: false, emergency: true } as const;
      const never = new AbortController().signal;
      for (let failures = 0; ; failures++) {
        try {
          const answer = await send('attempts.pause', { params: { id }, body }, { device });
          if (!mine.signal.aborted && !('elsewhere' in answer)) close(answer);
          return;
        } catch (error) {
          const code = codeOf(error);
          const passes = troubleOf(error, failures);
          if (passes) await waitFor(passes.wait, { signal: never, orOnline: code === 'UNREACHABLE' });
          else if (mine.signal.aborted) return;
          else if (code === 'DEVICE_MOVED') return lose(error);
          else if (isNotTheirs(error)) return fail(error);
          else {
            await catchUp().catch(() => undefined);
            if (standing.at === 'here' && isOver(standing.attempt)) close(standing.attempt);
            return;
          }
        }
      }
    },

    /** Finishing or giving up, with the code of a person's own press. */
    async end(route: 'attempts.finish' | 'attempts.abandon', confirm: string): Promise<AttemptView | undefined> {
      const mine = work;
      let answer: AttemptView | undefined;
      await asActive(async (extra) => {
        answer = await send(route, { params: { id } }, { ...extra, confirm });
      });
      if (!mine.signal.aborted && answer && !('elsewhere' in answer)) close(answer);
      return answer;
    },
    /** Asks the server whether the visit is over. Throws when that cannot be known now. */
    async askIfOver(): Promise<boolean> {
      await catchUp();
      if (standing.at !== 'here' || !isOver(standing.attempt)) return false;
      close(standing.attempt);
      return true;
    },
    /** He is not answering any more, or something is in his way. */
    async quiet(): Promise<void> {
      const isBusy = () => standing.at === 'here' && standing.saying !== undefined && !standing.saying.trouble;
      while (isBusy()) await waitFor(LOOK_AGAIN / 4, { signal: work.signal });
    },

    /** Back to him, at once as well. */
    async goBack(): Promise<void> {
      if (standing.at !== 'here') return;
      mark({ resting: false });
      await pausing;
      if (standing.at === 'here' && standing.resting === false && standing.attempt.status === 'paused') await resumed();
      if (standing.at === 'here' && standing.resting === false) mark({ resting: undefined });
    },
  };
}
