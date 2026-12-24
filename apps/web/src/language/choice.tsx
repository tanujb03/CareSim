'use client';
import { useControl } from '@caresim/copilot';
import { LANGUAGES, OWN_NAMES } from '@caresim/lang';
import { useId } from 'react';
import { useTranslations } from 'use-intl';

const NOTES = { en: undefined, hi: 'hindi', 'hi-Latn': 'hinglish', mr: 'marathi' } as const;

/** Every language that is ready, each in its own letters. Choosing changes the page at once. */
export function LanguageChoice({ value, onChange }: { value: string; onChange: (language: string) => void }) {
  const t = useTranslations('welcome');
  const name = useId();
  const marks = useControl('welcome.language', { label: t('language'), kind: 'choice', value });
  // In the order of the picture.
  const order = [...LANGUAGES].sort((a, b) => Number(a === 'hi-Latn') - Number(b === 'hi-Latn'));
  return (
    <fieldset {...marks}>
      <legend className="vh">{t('language')}</legend>
      {order.map((one) => {
        const note = NOTES[one];
        return (
          <label key={one} className="choice language">
            <input type="radio" name={name} checked={one === value} onChange={() => onChange(one)} />
            <span lang={one} className="heading">
              {OWN_NAMES[one]}
            </span>
            {note && <span className="small soft">{t(note)}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}
