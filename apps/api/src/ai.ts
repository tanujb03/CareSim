import { type Ai, type AiSettings, createAi, type DayCount, leftOutForPeople } from '@caresim/ai';
import { now } from './clock.ts';
import type { CountStore } from './http/limits.ts';
import type { Log } from './http/log.ts';

const HOUR = 60 * 60;
/** The hour that runs, and the 24 before it. */
const HOURS = Array.from({ length: 25 }, (_, i) => i);
/** All of them are about what somebody says on a visit. */
const OF_A_VISIT = ['listener', 'patient', 'picker', 'debrief'] as const;

/** Every call of the last 24 hours counts, hour by hour. So we never count less than the service, wherever its day begins. */
function dayCount(counts: CountStore): DayCount {
  const hour = () => Math.floor(now().getTime() / (HOUR * 1000));
  const read = async (model: string) => {
    const newest = hour();
    const all = await Promise.all(HOURS.map((ago) => counts.read('ai', `${model} ${newest - ago}`)));
    return all.reduce((sum, one) => sum + (one?.count ?? 0), 0);
  };
  return {
    read,
    async add(model) {
      await counts.add('ai', `${model} ${hour()}`, HOURS.length * HOUR);
      return read(model);
    },
  };
}

type Parts = { readonly settings: AiSettings; readonly counts: CountStore; readonly log: Log; send?: typeof fetch };

/** The AI services for this server. Says at the start whom it will not ask, though a setting names them (SDD 18). */
export function startAi({ settings, counts, log, send }: Parts): Ai {
  if (leftOutForPeople(settings, OF_A_VISIT).length > 0)
    log.server(
      'A provider in AI_CHAIN_LISTENER, AI_CHAIN_PATIENT, AI_CHAIN_PICKER or AI_CHAIN_DEBRIEF is not in AI_FOR_PEOPLE, and gets nothing of a visit',
    );
  if (leftOutForPeople(settings, ['copilot']).length > 0)
    log.server('A provider in AI_CHAIN_COPILOT is not in AI_FOR_PEOPLE, and gets nothing of what somebody asks for');
  const record: typeof log.asked = (call) => {
    log.asked(call);
    // A preview may end at short notice, and the next one then answers in its place, so nobody would notice.
    if (call.outcome === 404)
      log.server('An AI model in the settings does not exist any more. The line above names it');
  };
  return createAi({ settings, count: dayCount(counts), record, ...(send ? { send } : {}) });
}
