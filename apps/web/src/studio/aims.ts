'use client';
import type { Framework, Goal } from '@caresim/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { COURSES } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { course, goals } from './data.ts';

export type Aim = {
  id: string;
  text: string;
  /** Only for the words of a course. */
  course?: Pick<Framework, 'code' | 'version' | 'sourceUrl' | 'checkedOn'> & { unit: string };
};
/** The title of a unit begins with its code, as in "HSS/N6006: Provide…". */
export const codeOf = (title: string) => title.split(':', 1)[0] ?? title;
export const aimOf = ({ id, text }: Goal): Aim => ({ id, text: text.en ?? Object.values(text)[0] ?? '' });

/** Every goal that a scenario here may have: the centre's own, and those of the courses, each with where it is from. */
export function useAims() {
  const me = useMe();
  const { data: own = [] } = useQuery(goals(me));
  const { data: courses = [] } = useQuery(COURSES);
  const all = useQueries({ queries: courses.map(({ id }) => course(id)) }).flatMap(({ data }) => data ?? []);
  const official = all.flatMap((one): Aim[] =>
    one.units.flatMap(({ title, criteria }) =>
      criteria.map(({ id, text }) => ({ id, text, course: { ...one, unit: codeOf(title) } })),
    ),
  );
  const known = new Map([...own.map(aimOf), ...official].map((one) => [one.id, one]));
  return {
    of: (id: string) => known.get(id),
    /** One that was put away is still read where it stands, and can no longer be chosen. */
    centre: own.filter(({ active }) => active).map(aimOf),
    official,
  };
}
