import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { ApiError } from '../../http/errors.ts';
import { checkInThread } from './check.ts';

export type RunCheck = (
  content: ScenarioContent,
  approved: readonly string[],
  asked?: { readonly byGuest: boolean },
) => Promise<CheckReport>;

/**
 * Checks one after another. The free server has a tenth of a processor, and several large scenarios at once would leave
 * nothing for the people who are practising (SDD 8). Whoever would wait behind too many others is asked to come back.
 */
export function createChecks({ atOnce = 1, mostWaiting = 10, mostGuests = 2, run = checkOne } = {}): RunCheck {
  let running = 0;
  let guests = 0;
  const waiting: (() => void)[] = [];
  return async (content, approved, { byGuest } = { byGuest: false }) => {
    // Visitors of the public demo never fill the queue of those who work here.
    if (!byGuest) return inTurn(content, approved);
    if (guests >= mostGuests) throw new ApiError('RATE_LIMITED', { retryAfter: 10 });
    guests++;
    try {
      return await inTurn(content, approved);
    } finally {
      guests--;
    }
  };
  async function inTurn(content: ScenarioContent, approved: readonly string[]): Promise<CheckReport> {
    if (running >= atOnce) {
      if (waiting.length >= mostWaiting) throw new ApiError('RATE_LIMITED', { retryAfter: 10 });
      // Whoever ends hands its place on, so nobody can slip in between.
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else running++;
    try {
      return await run(content, approved);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  }
}

const checkOne: RunCheck = (content, approved) => checkInThread(content, { approved });
