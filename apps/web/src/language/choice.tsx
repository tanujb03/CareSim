'use client';
import { type ControlName, useControl } from '@caresim/copilot';
import { LANGUAGES, OWN_NAMES } from '@caresim/lang';
import { useId } from 'react';
import { useTranslations } from 'use-intl';

const NOTES = { en: undefined, hi: 'hindi', 'hi-Latn': 'hinglish', mr: 'marathi' } as const;

/** Every language that is ready, each in its own letters. Choosing changes the page at once. */
type LanguageChoiceProps = { name: ControlName; value: string; onChange: (language: string) => void };
export function LanguageChoice({ name, value, onChange }: LanguageChoiceProps) {
  const t = useTranslations('welcome');
  const group = useId();
  const marks = useControl(name, { label: t('language'), kind: 'choice', value });
  // In the order of the picture.
  const order = [...LANGUAGES].sort((a, b) => Number(a === 'hi-Latn') - Number(b === 'hi-Latn'));
  return (
    <fieldset {...marks}>
      <legend className="vh">{t('language')}</legend>
      {order.map((one) => {
        const note = NOTES[one];
        return (
          <label key={one} className="choice language">
            <input type="radio" name={group} checked={one === value} onChange={() => onChange(one)} />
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
