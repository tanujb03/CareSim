'use client';
import type { AnswerOf } from '@caresim/contracts';
import { createConfirm } from '@caresim/copilot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Called } from './addresses.ts';
import { type Sends, written } from './call.ts';
import { ASK_AGAIN, codeOf, useSend, willPass } from './data.ts';

/** Those that need a person's own press (API 2.4). */
type Critical = Extract<
  Called,
  | 'people.invite'
  | 'people.setRoles'
  | 'people.remove'
  | 'batches.archive'
  | 'versions.decide'
  | 'versions.publish'
  | 'versions.suspend'
  | 'versions.restore'
  | 'versions.retire'
  | 'versions.discard'
  | 'attempts.finish'
  | 'attempts.abandon'
  | 'review.override'
  | 'review.complete'
  | 'review.completeGroup'
>;

/** Long enough for a call that was still on its way when the connection came back. */
export const SETTLES = 2000;

/**
 * Where a critical act stands. "looking": the answer was lost, so we ask what became of it until we know.
 * "notDone": we looked, and nothing had happened. "notSent": it never left, so nothing changed.
 */
export type Standing =
  | { at: 'ready' | 'working' | 'looking' | 'notDone' | 'notSent' }
  | { at: 'refused'; error: unknown };

type Outcome<K extends Critical> = {
  /** It was done, and this is the answer. Without an answer it was lost on the way. */
  done: (answer: AnswerOf<K> | undefined) => void;
  /** Asks the API whether it was done. Throws when that cannot be known now. */
  look: (sent: Sends<K>) => Promise<boolean>;
  /** Sends it another way, such as with the key of the device that has the visit. */
  send?: (sent: Sends<K>, code: string) => Promise<AnswerOf<K> | undefined>;
};

const wait = (ms: number) => new Promise((later) => setTimeout(later, ms));
/** No answer, or one that does not say whether it was saved. */
export const mayBeDone = (error: unknown) => willPass(error) || codeOf(error) === 'INTERNAL';

/**
 * One critical act: a press, a code for exactly this, and the call. It is never sent a second time by itself. When the
 * answer is lost, the page looks at what happened, and says that (API 2.4, INV-10).
 */
export function useCritical<K extends Critical>(route: K, outcome: Outcome<K>) {
  const send = useSend();
  const [standing, setStanding] = useState<Standing>({ at: 'ready' });
  const running = useRef(false);
  const here = useRef(true);
  const latest = useRef(outcome);
  useEffect(() => {
    latest.current = outcome;
  });
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const confirm = useMemo(
    () => createConfirm(async (about) => (await send('me.confirm', { body: about })).code),
    [send],
  );

  /** Gives how it ended. */
  const press = useCallback(
    async (click: Event, sends: Sends<K>): Promise<Standing> => {
      if (running.current) return { at: 'working' };
      running.current = true;

      /** Until it is known. A "no" counts only when it is heard twice. */
      const happened = async (): Promise<boolean | undefined> => {
        let no = false;
        while (here.current) {
          try {
            if (await latest.current.look(sends)) return true;
            if (no) return false;
            no = true;
            await wait(SETTLES);
          } catch (error) {
            if (!mayBeDone(error)) throw error;
            await wait(ASK_AGAIN);
          }
        }
        return undefined;
      };

      const act = async (): Promise<Standing> => {
        let code: string;
        try {
          code = await confirm(click, { route, ...written(route, sends) });
        } catch (error) {
          return mayBeDone(error) ? { at: 'notSent' } : { at: 'refused', error };
        }
        try {
          const { send: own } = latest.current;
          latest.current.done(own ? await own(sends, code) : await send(route, sends, { confirm: code }));
        } catch (error) {
          if (!mayBeDone(error)) return { at: 'refused', error };
          setStanding({ at: 'looking' });
          const known = await happened();
          if (known === false) return { at: 'notDone' };
          if (known) latest.current.done(undefined);
        }
        return { at: 'ready' };
      };

      setStanding({ at: 'working' });
      const end = await act().catch((error: unknown): Standing => ({ at: 'refused', error }));
      running.current = false;
      setStanding(end);
      return end;
    },
    [confirm, send, route],
  );
  const clear = useCallback(() => setStanding({ at: 'ready' }), []);
  return { press, standing, clear, busy: standing.at === 'working' || standing.at === 'looking' };
}
