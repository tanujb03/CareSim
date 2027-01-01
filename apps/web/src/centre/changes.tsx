'use client';
import type { AuditEntry, CentreRole } from '@caresim/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { allBatches, COURSES, everybody } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { useDate } from '../language/day.ts';
import { useLanguageName } from './languages.ts';
import { useRoles } from './person.ts';

type Value = NonNullable<AuditEntry['after']>[string];
/** Fields that hold the IDs of people, and those that hold the IDs of batches. */
const OF_PEOPLE = ['trainerIds', 'memberIds', 'handedOverTo', 'recipientIds'];
const OF_BATCHES = ['batch', 'leftBatches', 'batchId'];
const listOf = (value: Value): string[] => (Array.isArray(value) ? value : [value]).map(String);
const isEmpty = (value: Value | undefined) =>
  value === undefined || value === null || value === 0 || value === '' || (Array.isArray(value) && value.length === 0);

export type Change = { name: string; label: string; before: string | undefined; after: string };

/** Says what the log holds in words: what somebody did, and what it was before and after. The log holds IDs only. */
export function useChanges() {
  const t = useTranslations();
  const me = useMe();
  const rolesOf = useRoles();
  const languageName = useLanguageName();
  const date = useDate();
  const { data: people = [] } = useQuery(everybody(me));
  const { data: batches = [] } = useQuery(allBatches(me));
  const { data: courses = [] } = useQuery(COURSES);
  const person = (id: string) => people.find((one) => one.id === id)?.name ?? t('activity.aPerson');
  const batch = (id: string) => batches.find((one) => one.id === id)?.name ?? t('activity.aBatch');

  function did({ action: name, target, after }: AuditEntry): string {
    // A reviewer approves or gives back, and the log calls both the same.
    const action =
      name === 'versions.decide'
        ? `${name}.${after?.status === 'approved' ? 'approve' : 'return'}`
        : name === 'attempts.move'
          ? `${name}.${after?.how === 'reopened' ? 'reopened' : 'moved'}`
          : name;
    // A kind of change that is newer than this page has no sentence yet.
    const key = `activity.did.${action}` as 'activity.did.people.invite';
    if (!t.has(key)) return t('activity.did.other');
    return t(key, { target: target.kind === 'batch' ? batch(target.id) : person(target.id) });
  }

  function say(name: string, value: Value): string {
    if (OF_PEOPLE.includes(name)) return listOf(value).map(person).join(', ');
    if (OF_BATCHES.includes(name)) return listOf(value).map(batch).join(', ');
    if (name === 'roles') return rolesOf(listOf(value) as CentreRole[]);
    if (name === 'status') return t(`activity.status.${value as 'active'}`);
    if (name === 'keepMonths') return t('settings.months', { count: Number(value) });
    if (name === 'due') return date(`${value}T06:30:00Z`);
    if (name === 'languages') return listOf(value).map(languageName).join(', ');
    if (name === 'frameworkId') {
      const course = courses.find(({ id }) => id === value);
      return course ? t('batches.courseName', { code: course.code, version: course.version }) : '';
    }
    if (typeof value === 'boolean') return t(value ? 'activity.yes' : 'activity.no');
    return typeof value === 'object' && value !== null ? '' : String(value);
  }

  /** Only what has a name for people. Nothing that was empty and stays empty. */
  function changes({ before = {}, after = {} }: AuditEntry): Change[] {
    return Object.keys({ ...before, ...after }).flatMap((name) => {
      const label = `activity.field.${name}` as 'activity.field.name';
      const [was, is] = [before[name], after[name]];
      if (!t.has(label) || (isEmpty(was) && isEmpty(is))) return [];
      // Nor a state that is newer than this page, such as that of a scenario.
      const isKnown = (value: Value | undefined) =>
        isEmpty(value) || t.has(`activity.status.${value}` as 'activity.status.active');
      if (name === 'status' && !(isKnown(was) && isKnown(is))) return [];
      const words = (value: Value | undefined) =>
        (isEmpty(value) ? '' : say(name, value as Value)) || t('conflict.nothing');
      return [{ name, label: t(label), before: was === undefined ? undefined : words(was), after: words(is) }];
    });
  }
  return { did, changes, people };
}
