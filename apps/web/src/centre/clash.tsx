'use client';
import { type ControlName, control } from '@caresim/copilot';
import { PickOne } from '@caresim/ui';
import { useFormatter, useTranslations } from 'use-intl';
import { useDate } from '../language/day.ts';
import { type Draft, same } from './drafts.ts';

type ClashChoiceProps<V> = {
  name: ControlName;
  draft: Draft<V>;
  /** The name of a field, and its value in words. */
  label: (key: keyof V) => string;
  words: (key: keyof V, value: V[keyof V]) => string;
  onChoose: (some: Partial<V>) => void;
};

/** Two people changed the same thing: who, when, what each made of it, and which one it shall be. */
export function ClashChoice<V extends object>({ name, draft, label, words, onChoose }: ClashChoiceProps<V>) {
  const t = useTranslations('conflict');
  const format = useFormatter();
  const date = useDate();
  const { clash, values } = draft;
  if (!clash) return null;
  const { by, at, theirs, yours, about } = clash;
  const time = at && `${date(at)}, ${format.dateTime(new Date(at), { hour: 'numeric', minute: '2-digit' })}`;
  return (
    <div className="card">
      <div role="alert">
        <h3 className="work-label">{by ? t('title', { name: by }) : t('titleSomeone')}</h3>
        {time && <p>{t('says', { time })}</p>}
      </div>
      {about.map((key) => {
        const say = (value: V[keyof V]) => words(key, value) || t('nothing');
        const chosen = same(values[key], theirs[key]) ? 'theirs' : same(values[key], yours[key]) ? 'yours' : '';
        return (
          <PickOne
            key={String(key)}
            control={control(name, String(key))}
            label={label(key)}
            options={[
              { value: 'theirs', label: t('theirs', { value: say(theirs[key]) }) },
              { value: 'yours', label: t('yours', { value: say(yours[key]) }) },
            ]}
            value={chosen}
            onChange={(which) =>
              onChoose({ [key]: (which === 'theirs' ? theirs : yours)[key] } as unknown as Partial<V>)
            }
          />
        );
      })}
    </div>
  );
}
