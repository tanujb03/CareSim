// Days as text, "2026-12-25". They belong to a calendar, not to a clock, so every sum is done in UTC.
const DAY = 86_400_000;

const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);
const textOf = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => textOf(new Date(dateOf(day).getTime() + n * DAY));

/** The same day in another month, or that month's last day. */
export function addMonths(day: string, n: number): string {
  const date = dateOf(day);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n + 1, 0));
  last.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()));
  return textOf(last);
}

/** Monday is 0. */
export const weekday = (day: string) => (dateOf(day).getUTCDay() + 6) % 7;

/** The weeks of a day's month, from Monday, with empty places before the 1st and after the last. */
export function weeksOf(day: string): (string | null)[][] {
  const first = `${day.slice(0, 8)}01`;
  const count = Number(addDays(addMonths(first, 1), -1).slice(8));
  const places = [
    ...Array<null>(weekday(first)).fill(null),
    ...Array.from({ length: count }, (_, i) => addDays(first, i)),
  ];
  while (places.length % 7) places.push(null);
  return Array.from({ length: places.length / 7 }, (_, w) => places.slice(w * 7, w * 7 + 7));
}

export function format(day: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(dateOf(day));
}

/** "Friday 25 December", as on the screens. */
export function longDay(day: string, locale: string): string {
  const part = (options: Intl.DateTimeFormatOptions) => format(day, locale, options);
  return [part({ weekday: 'long' }), part({ day: 'numeric' }), part({ month: 'long' })].join(' ');
}
