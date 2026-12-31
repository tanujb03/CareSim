'use client';
import { dayInIndia } from '@caresim/contracts';
import { useFormatter, useTranslations } from 'use-intl';

const DAY = 86_400_000;
/** How many days ago a day was, such as "2026-12-24". */
const daysAgo = (day: string) => Math.round((Date.parse(dayInIndia(new Date())) - Date.parse(day)) / DAY);
const noon = (day: string) => new Date(`${day}T06:30:00Z`);

/** "Today", "Yesterday", "6 days ago", or "Not yet": when somebody was last here. */
export function useLastSeen(): (day: string | undefined) => string {
  const t = useTranslations('people');
  const format = useFormatter();
  return (day) => {
    if (day === undefined) return t('notYet');
    const ago = daysAgo(day);
    if (ago <= 0) return t('today');
    return ago === 1 ? t('yesterday') : format.relativeTime(noon(day), noon(dayInIndia(new Date())));
  };
}

/**
 * When a visit is due: "Today", a weekday inside a week, and otherwise the date. `within` is for the middle of a sentence,
 * and `hasPassed` for "Was Monday".
 */
export function useDueDay(): (day: string) => { words: string; within: string; hasPassed: boolean } {
  const t = useTranslations('people');
  const format = useFormatter();
  const date = useDate();
  return (day) => {
    const ago = daysAgo(day);
    const words =
      ago === 0
        ? t('today')
        : Math.abs(ago) < 7
          ? format.dateTime(noon(day), { weekday: 'long' })
          : date(noon(day).toISOString());
    return { words, within: ago === 0 ? t('todayWithin') : words, hasPassed: ago > 0 };
  };
}

/** The sentence about the last day of a visit, for the person who goes on it: "Due Friday." */
export function useDue(): (day: string) => string {
  const t = useTranslations('visits');
  const dueDay = useDueDay();
  return (day) => {
    const { words, hasPassed } = dueDay(day);
    if (hasPassed) return t('wasDue', { day: words });
    const ahead = -daysAgo(day);
    if (ahead === 0) return t('dueToday');
    return ahead === 1 ? t('dueTomorrow') : t('due', { day: words });
  };
}

/** "3 December", with the year if it was another one. */
export function useDate(): (at: string) => string {
  const format = useFormatter();
  return (at) => {
    const [then, now] = [dayInIndia(new Date(at)), dayInIndia(new Date())];
    const year = then.slice(0, 4) === now.slice(0, 4) ? {} : { year: 'numeric' as const };
    // The parts by themselves: in English they would come as "December 3".
    const part = (options: { day?: 'numeric'; month?: 'long'; year?: 'numeric' }) =>
      format.dateTime(new Date(at), options);
    return [part({ day: 'numeric' }), part({ month: 'long' }), ...(year.year ? [part(year)] : [])].join(' ');
  };
}

/** "Today, 2:41 PM", "Yesterday", "Monday", then the date. */
export function useWhen(): (at: string) => string {
  const t = useTranslations();
  const format = useFormatter();
  const date = useDate();
  return (at) => {
    const ago = daysAgo(dayInIndia(new Date(at)));
    const time = format.dateTime(new Date(at), { hour: 'numeric', minute: '2-digit' });
    if (ago <= 0) return t('activity.todayAt', { time });
    if (ago === 1) return t('people.yesterday');
    return ago < 7 ? format.dateTime(new Date(at), { weekday: 'long' }) : date(at);
  };
}
