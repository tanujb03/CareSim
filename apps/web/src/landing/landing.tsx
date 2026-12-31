'use client';
import './landing.css';
import { control } from '@caresim/copilot';
import { Button, DemoLabel, TextField } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ALIVE } from '../api/data.ts';
import { TheRoom } from './the-room.tsx';

/**
 * The first moment (screens Main and LandingPhone): his room, he looks up, one line, and one place to answer. It comes
 * from the server as it is seen, so all of it stands there before any script has run.
 */
export function Landing() {
  const t = useTranslations('landing');
  // Wakes the API (SDD 19). Nobody waits for it: he looks up all the same.
  useQuery(ALIVE);
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => event.preventDefault();
  return (
    // Always by day: it is morning in his room, whatever the light where somebody reads this.
    <main className="landing wall" data-theme="day">
      <header className="landing-top">
        <span className="landing-brand">{t('brand')}</span>
        <nav className="landing-ways">
          <span className="wide-only">
            <Button control={control('landing.around')} kind="text" label={t('aroundFirst')} href="/look-around" />
          </span>
          <Button control={control('landing.signIn')} kind="paper" label={t('signIn')} href="/sign-in" />
        </nav>
      </header>
      <TheRoom />
      <section className="landing-bar dado">
        <h1 className="sign landing-line">{t('line')}</h1>
        <form className="landing-say" onSubmit={submit} noValidate>
          <div className="landing-words">
            <TextField
              control={control('landing.words')}
              label={t('what')}
              placeholder={t('now')}
              autoComplete="off"
              value={text}
              onChange={setText}
            />
            <Button control={control('landing.say')} kind="chalk" type="submit" label={t('say')} />
          </div>
          <p className="small soft">{t('languages')}</p>
          <DemoLabel />
        </form>
      </section>
    </main>
  );
}
