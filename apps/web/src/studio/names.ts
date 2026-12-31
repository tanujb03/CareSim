'use client';
import { useTranslations } from 'use-intl';
import { EVENT_WORDS } from './events.ts';
import { useStudio } from './frame.tsx';
import type { Line } from './lines.ts';

/** What a trainee does, as it stands after "they": an event of the library, or one that the author wrote. */
export function useEventName(): (id: string) => string {
  const t = useTranslations('studio.events');
  const { text } = useStudio().content;
  return (id) => (EVENT_WORDS.has(id) ? t(id) : (text.en?.events?.[id]?.name ?? id));
}

/** How a line is called where it is written. */
export function useLineName(): (line: Line) => string {
  const t = useTranslations('studio');
  const event = useEventName();
  return ({ says }) => {
    if (says.is === 'preparedOne') return says.name;
    if ('name' in says) return t(`lines.${says.is}`, { name: says.name });
    if (says.is === 'event') return t('lines.event', { name: event(says.event) });
    if ('event' in says) {
      const words = t(`lines.${says.is}`, { event: event(says.event) });
      return says.n ? `${words} (${says.n})` : words;
    }
    return says.is === 'hint' ? t('lines.hint', { n: says.n }) : t(`lines.${says.is}`);
  };
}
