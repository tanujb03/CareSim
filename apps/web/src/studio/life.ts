import type { Me, Scenario, Version } from '@caresim/contracts';
import { isManager, isReviewer, isTrainer } from '../shell/roles.ts';

type Status = Version['status'];
type Entry = Scenario['versions'][number];
const newest = ({ versions }: Scenario, ...which: Status[]): Entry | undefined =>
  versions.filter(({ status }) => which.includes(status)).sort((a, b) => b.n - a.n)[0];

/** The one that trainees have, or had until it was paused. */
export const openOf = (one: Scenario) => newest(one, 'published', 'suspended');
/** What comes after it. */
export const nextOf = (one: Scenario): Entry | undefined => {
  const next = newest(one, 'draft', 'in_review', 'approved');
  return next && next.n > (openOf(one)?.n ?? 0) ? next : undefined;
};
/** Where "Open" leads: to what is being written, else to what trainees have, else to the last there was. */
export const shownOf = (one: Scenario): number =>
  (nextOf(one) ?? openOf(one))?.n ?? Math.max(...one.versions.map(({ n }) => n));
export const newestOf = ({ versions }: Scenario): number => Math.max(...versions.map(({ n }) => n));

/** The one before this. Versions that were thrown away leave gaps between the numbers. */
export const olderThan = ({ versions }: Scenario, n: number): number | undefined =>
  versions
    .map((one) => one.n)
    .filter((one) => one < n)
    .sort((a, b) => b - a)[0];
/** Those that wait for a reviewer. */
export const waitingOf = ({ versions }: Scenario): Entry | undefined =>
  versions.find(({ status }) => status === 'in_review');

/** Who reads the scenarios of a centre (API 4.4). */
export const mayRead = (me: Me): boolean => isTrainer(me) || isReviewer(me) || isManager(me);
export const mayWrite = isTrainer;
/** Those who write or judge see secrets. The API leaves them out for everybody else. */
export const seesSecrets = (me: Me): boolean => isTrainer(me) || isReviewer(me);

/** Only its author sends a version to a reviewer (design 5.1). Whoever began the scenario may be somebody else. */
export const isMine = ({ versions }: Scenario, n: number): boolean => versions.some((one) => one.n === n && one.mine);

export type Act = 'pause' | 'restore' | 'retire' | 'discard';
/** What is worth offering, by the table of design 5.1. The API decides. */
export function actsOn(one: Scenario, me: Me): { act: Act; n: number }[] {
  const [open, draft] = [openOf(one), newest(one, 'draft')];
  const offered = (act: Act, entry: Entry | undefined, may: boolean | undefined) =>
    entry && may ? [{ act, n: entry.n }] : [];
  const [live, paused] = [open?.status === 'published', open?.status === 'suspended'];
  return [
    ...offered('pause', open, live && (open?.mine || isReviewer(me) || isManager(me))),
    ...offered('restore', open, paused && isReviewer(me)),
    ...offered('retire', open, open?.mine || isManager(me)),
    ...offered('discard', draft, draft?.mine),
  ];
}
/** Only one version at a time is unfinished. An approved one can no longer be mended, so another may follow it. */
export const canBegin = (one: Scenario, me: Me): boolean => mayWrite(me) && !newest(one, 'draft', 'in_review');
