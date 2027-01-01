'use client';
import { control } from '@caresim/copilot/studio';
import { PickOne } from '@caresim/ui';
import { useFormatter, useTranslations } from 'use-intl';
import { useDate } from '../language/day.ts';
import { EVENT_WORDS } from './events.ts';
import { unsavedMarks } from './leaving.ts';
import type { Clash } from './merge.ts';
import type { Saving } from './saver.ts';

type ClashesProps = { saving: Saving; onChoose: (clash: Clash, which: 'theirs' | 'yours') => void };

/** Two people changed the same thing in one draft (screen "Studio", "conflict"). Everything else went together. */
export function Clashes({ saving: { clash, content }, onChoose }: ClashesProps) {
  const t = useTranslations('studio');
  const say = useTranslations('conflict');
  const format = useFormatter();
  const date = useDate();
  if (!clash) return null;
  const { by, at, about } = clash;
  const time = at && `${date(at)}, ${format.dateTime(new Date(at), { hour: 'numeric', minute: '2-digit' })}`;

  const labelOf = ({ path }: Clash): string => {
    const [first, second = '', part, id = '', last] = path;
    const name = (who: string) => content.text.en?.characters?.[who]?.name ?? t('person.nameless');
    if (first === 'characters') {
      if (part === 'age') return t('person.age');
      if (part === 'speechStyle') return t('person.speaks', { name: name(second) });
      if (part === 'figure' || part === 'voice') return t('person.figure');
      if (part === 'languages') return t('person.languages');
    }
    if (first === 'facts' && part === 'visibility') return t('fact.kind');
    if (first === 'text' && part === 'characters')
      return last === 'persona' ? t('person.persona', { name: name(id) }) : t('person.name');
    if (first === 'text' && part === 'facts') {
      const owner = content.facts.find((fact) => fact.id === id)?.character ?? '';
      return last === 'tell' ? t('fact.tell', { name: name(owner) }) : t('fact.wording');
    }
    return first === 'rules' ? t('fact.opens') : t('aPart');
  };
  const inWords = (value: unknown): string => {
    if (value === undefined || value === '') return say('nothing');
    if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
    if (value === 'hidden') return t('fact.secret');
    if (value === 'known') return t('fact.open');
    if (Array.isArray(value) && value.every((one) => typeof one === 'string')) return value.join(', ');
    if (typeof value === 'string' || typeof value === 'number')
      return EVENT_WORDS.has(value) ? t(`events.${value}`) : String(value);
    const on: unknown = Reflect.get(Object(value), 'on');
    return EVENT_WORDS.has(on) ? t(`events.${on}`) : t('aPart');
  };
  return (
    // Either of the two can hold a secret, so the Copilot never reads this (INV-01).
    <div className="card" data-private {...unsavedMarks}>
      <div role="alert">
        <h2 className="work-label">{by ? say('title', { name: by }) : say('titleSomeone')}</h2>
        {time && <p>{say('says', { time })}</p>}
      </div>
      {about.map((one) => (
        <PickOne
          key={one.path.join('.')}
          control={control('studio.settle', one.path.join('.'))}
          label={labelOf(one)}
          options={[
            { value: 'theirs', label: say('theirs', { value: inWords(one.theirs) }) },
            { value: 'yours', label: say('yours', { value: inWords(one.yours) }) },
          ]}
          value=""
          onChange={(which) => onChoose(one, which === 'theirs' ? 'theirs' : 'yours')}
        />
      ))}
    </div>
  );
}
