'use client';
import { dayInIndia } from '@caresim/contracts';
import { useLocale, useTimeZone, useTranslations } from 'use-intl';
import { useDate } from '../language/day.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "4:10", without "PM": the words beside it say which part of the day it was. */
export function useClock(): (at: string) => string {
  const locale = useLocale();
  const timeZone = useTimeZone();
  return (at) =>
    new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone })
      .formatToParts(new Date(at))
      .filter(({ type }) => type !== 'dayPeriod')
      .map(({ value }) => value)
      .join('')
      .trim();
}

/** "It started at 4:10 this afternoon." */
export function useStarted(): (at: string) => string {
  const t = useTranslations('elsewhere');
  const clock = useClock();
  const date = useDate();
  return (at) => {
    const [day, today] = [dayInIndia(new Date(at)), dayInIndia(new Date())];
    const hour = (Date.parse(at) - Date.parse(`${day}T00:00:00+05:30`)) / HOUR;
    const part = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
    const ago = Date.parse(today) - Date.parse(day);
    const which = ago <= 0 ? 'today' : ago === DAY ? 'yesterday' : 'earlier';
    return t(`${which}${part}`, { time: clock(at), date: date(at) });
  };
}
