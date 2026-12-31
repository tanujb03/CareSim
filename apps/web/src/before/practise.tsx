'use client';
import type { LibraryItem, Me } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { DemoLabel, SelectField } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { useLanguageName } from '../centre/languages.ts';
import { Gate } from '../shell/gate.tsx';
import { library } from './data.ts';
import { SmallDoor } from './small-door.tsx';

/** What can be practised on one's own (screen "Practise"). */
export function Practise({ me }: { me: Me }) {
  const t = useTranslations('practise');
  const nameOf = useLanguageName();
  const [language, setLanguage] = useState('');
  const every = useQuery(library(me));
  const some = useQuery({ ...library(me, language), enabled: language !== '' });
  const languages = [...new Set(every.data?.flatMap((one) => one.languages))];
  return (
    <>
      <h1 className="title">{t('title')}</h1>
      <p className="body soft">{t('onlyYou')}</p>
      {languages.length > 1 && (
        <SelectField
          control={control('practise.language')}
          label={t('language')}
          options={[{ value: '', label: t('every') }, ...languages.map((one) => ({ value: one, label: nameOf(one) }))]}
          value={language}
          onChange={setLanguage}
        />
      )}
      <Gate query={language === '' ? every : some}>
        {(items) =>
          items.length === 0 ? (
            <p className="body">{t('nobody')}</p>
          ) : (
            <ul className="list">
              {items.map((item) => (
                <Row key={item.scenarioId} item={item} own={me.settings.language} />
              ))}
            </ul>
          )
        }
      </Gate>
      <DemoLabel />
    </>
  );
}

function Row({ item, own }: { item: LibraryItem; own: string }) {
  const t = useTranslations('practise');
  const format = useFormatter();
  const nameOf = useLanguageName();
  const { scenarioId, title, open, whyClosed, people, practise, languages } = item;
  const about = [people[0]?.name, ...practise].filter(Boolean).map((words) => `${words}.`.replace('..', '.'));
  const isInOwn = languages.some((one) => one === own);
  const others = format.list(languages.map(nameOf));
  return (
    <SmallDoor
      name="practise.goIn"
      id={scenarioId}
      title={title}
      {...(open ? { href: `/practise/${scenarioId}` } : {})}
    >
      {open ? about.join(' ') : whyClosed}
      {open && !isInOwn && (
        <>
          <br />
          {t('notYet', { language: nameOf(own), others })}
        </>
      )}
    </SmallDoor>
  );
}
