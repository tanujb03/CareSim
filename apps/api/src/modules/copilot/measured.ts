import type { Thought } from '@caresim/ai';
import type { CopilotScreen, StepCopilot } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import { now, setNow } from '../../clock.ts';
import { connectTo } from '../../data/connect.ts';
import { migrate } from '../../data/migrations.ts';
import { memoryCounts } from '../../http/limits.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import type { CopilotMind } from './mind.ts';
import { createRuns } from './runs.ts';

// What the AI test of the Copilot plays with, so that what is measured is what runs (SDD 4.1): a whole run with every
// check of the server, in a database of its own. Only the model and the browser come from outside.
export type { CopilotMind } from './mind.ts';

type Result = z.infer<typeof StepCopilot>['result'];
export type Sent = {
  readonly action: 'click' | 'type' | 'choose';
  readonly controlId: string;
  readonly value?: string;
};
export type PlayedBrowser = {
  screen(): CopilotScreen;
  /** Does a step, as the hand in a page does. */
  take(step: Sent): Result;
  /** What the person says to a question. Nothing: nobody answers, and the run ends here. */
  answer(question: string): string | undefined;
};
export type Played = {
  readonly ended: 'done' | 'ask' | 'handover';
  /** The control that the person is asked to press. */
  readonly controlId?: string;
  /** What the model thought last, and nothing if the server ended it. */
  readonly last?: Thought;
  readonly said: string;
};

/** Gives a place to play runs in. The address is one of a database that holds nothing else. */
export async function openPlayground(address: string) {
  const client = await connectTo(address).connect();
  const db: Db = client.db(`played-${newId()}`);
  await migrate(db);

  async function play(request: string, mind: CopilotMind, browser: PlayedBrowser): Promise<Played> {
    const caller: Session = { userId: newId(), centreId: newId(), roles: ['manager'] };
    let last: Thought | undefined;
    const listening: CopilotMind = async (...given) => {
      last = undefined;
      const answer = await mind(...given);
      if (answer.ok) last = answer.data;
      return answer;
    };
    const identity = { languageOf: async () => 'en' as const };
    const runs = createRuns({ db, identity, mind: listening, counts: memoryCounts() });
    const id = newId();
    // The free calls of a test are far apart, and a run may only take three minutes. So its clock stands still.
    setNow(now());
    try {
      let heard: { event: string; data: Record<string, unknown> } | undefined;
      const tell = (event: string, data: unknown) => {
        if (event !== 'plan') heard = { event, data: data as Record<string, unknown> };
      };
      await runs.start(caller, { id, request, speed: 'show_me', ...browser.screen() }, tell);
      for (let n = 0; ; ) {
        const { event, data } = heard ?? { event: 'nothing', data: {} };
        const text = (name: string) => String(data[name] ?? '');
        n = Number(data.n ?? n);
        const thought = last === undefined ? {} : { last };
        if (event === 'step') {
          // A kept step goes out without a thought.
          last = undefined;
          const result = browser.take(data as unknown as Sent);
          await runs.step(caller, id, { n, result, ...browser.screen() }, tell);
        } else if (event === 'ask') {
          const answer = browser.answer(text('question'));
          if (answer === undefined) return { ended: 'ask', said: text('question'), ...thought };
          await runs.step(caller, id, { n, result: { ok: true }, answer, ...browser.screen() }, tell);
        } else if (event === 'handover') {
          return { ended: 'handover', said: text('why'), controlId: text('controlId'), ...thought };
        } else return { ended: 'done', said: text('summary'), ...thought };
      }
    } finally {
      setNow();
    }
  }
  return {
    play,
    async close(): Promise<void> {
      await db.dropDatabase();
      await client.close();
    },
  };
}
