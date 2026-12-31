import type { ScenarioContent } from '@caresim/contracts';
import { playEvent, startState } from '@caresim/engine';
import { NAMING } from './edits.ts';

/** Where a visit stands after a step. The first one is before anything has happened. */
export type Moment = {
  readonly event?: string;
  readonly stage: string;
  readonly ending?: string;
  readonly trust?: number;
};

/**
 * Plays the steps that the checker gives, with the same engine that runs a visit, so what is shown is what happens.
 * Nothing: the steps do not say which of several secrets was named, and a guess could show something else.
 */
export function replay(content: ScenarioContent, path: readonly string[]): Moment[] | undefined {
  const secrets = content.facts.filter(({ visibility }) => visibility === 'hidden');
  if (path.includes(NAMING) && secrets.length !== 1) return undefined;
  let state = startState(content);
  const moment = (event?: string): Moment => ({
    ...(event === undefined ? {} : { event }),
    stage: state.stage,
    ...(state.ending === undefined ? {} : { ending: state.ending }),
    ...(state.vars.trust === undefined ? {} : { trust: state.vars.trust }),
  });
  const moments = [moment()];
  for (const event of path) {
    const played = playEvent(content, state, event, secrets[0]?.id);
    // Rules that never settle: the visit gets no further than this.
    if (played.ok) state = played.state;
    moments.push(moment(event));
  }
  return moments;
}

/** One after the other, each place that the visit comes to. A step that changes no place leads to none. */
export type Stop = { readonly id: string; readonly isEnding: boolean; readonly from: number };
export function stopsOf(moments: readonly Moment[]): Stop[] {
  const stops: Stop[] = [];
  moments.forEach(({ stage, ending }, from) => {
    const last = stops.at(-1);
    if (last?.isEnding) return;
    if (last?.id !== stage) stops.push({ id: stage, isEnding: false, from });
    if (ending !== undefined) stops.push({ id: ending, isEnding: true, from });
  });
  return stops;
}
