import { dayInIndia } from '@caresim/contracts';

const WEEK = 7 * 86_400_000;

/** From which day Activity shows at first: the first of this month, or a week back while the month is younger than that. */
export function since(now: Date): string {
  const [first, weekAgo] = [`${dayInIndia(now).slice(0, 8)}01`, dayInIndia(new Date(now.getTime() - WEEK))];
  if (weekAgo < first) return weekAgo;
  return first;
}
