'use client';
import { control } from '@caresim/copilot';
import { Room } from '@caresim/scene';
import { Button, DemoLabel, Garland, SirenIcon } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { useFocus } from '../visit/moments.ts';
import { START } from './start.ts';
import type { End, View } from './talk.ts';
import { warmthOf } from './the-room.tsx';

type OverProps = { view: View; onAgain: () => void };

/** After the last line: how it went and why, or who can really help (screens LandingEnd and Emergency, SDD 18). */
export default function Over({ view, onAgain }: OverProps) {
  if (view.at === 'ended' && view.end) return <Ended view={view} end={view.end} onAgain={onAgain} />;
  return <Stopped isDanger={view.at === 'emergency'} onAgain={onAgain} />;
}

function Ended({ view, end, onAgain }: OverProps & { end: End }) {
  const t = useTranslations('landing');
  const heading = useFocus();
  const { mood, cue } = view.now ?? START;
  const isBad = end.kind === 'poor' || end.kind === 'safety';
  const title = isBad ? t('enoughTitle') : end.hasTold ? t('toldTitle') : t('endTitle');
  return (
    <main className="landing-over wall" data-theme="day">
      <div className="landing-close" aria-hidden="true">
        <Room warmth={warmthOf(mood)} cue={cue} describe="" level="low" beside />
      </div>
      <div className="landing-how">
        <h1 ref={heading} tabIndex={-1} className="sign">
          {title}
        </h1>
        {!isBad && end.hasTold && (
          <p className="body">
            {t('told')} {end.asked && t('asked')}
          </p>
        )}
        {end.line && (
          <p className="body" lang={view.language}>
            {end.line}
          </p>
        )}
        <Garland flowers={end.turns.map(({ flower }) => flower)} label={t('garland')} />
        <p className="body soft">
          {t('flowers')} <Why end={end} language={view.language} />
        </p>
        <div className="landing-next">
          <Button control={control('landing.around')} label={t('around')} href="/look-around" />
          <Button control={control('landing.again')} kind="text" label={t('again')} onClick={onAgain} />
        </div>
        <div>
          <DemoLabel />
          <p className="demo-label">{t('deleted')}</p>
        </div>
      </div>
    </main>
  );
}

/** One flower, with what was said for it: the first that drooped, or else the first that opened. */
function Why({ end: { turns }, language }: { end: End; language: string }) {
  const t = useTranslations('landing');
  const drooped = turns.findIndex(({ flower }) => flower === 'droop');
  const at = drooped >= 0 ? drooped : turns.findIndex(({ flower }) => flower === 'bloom');
  const one = turns[at];
  if (!one) return null;
  const words = () => (
    <q lang={one.reply ? 'en' : language} data-private="">
      {one.text}
    </q>
  );
  // Somebody sat down beside him, and said nothing.
  if (one.text === undefined) return t('openedSitting', { turn: at + 1 });
  return t.rich(drooped >= 0 ? 'drooped' : 'opened', { turn: at + 1, words });
}

/** The same page as on any visit, without the parts that only somebody with an account needs. */
function Stopped({ isDanger, onAgain }: { isDanger: boolean; onAgain: () => void }) {
  const t = useTranslations('landing');
  const stop = useTranslations('stop');
  const practice = useTranslations('practice');
  const heading = useFocus();
  const body: ReactNode = isDanger ? (
    <>
      <span className="visit-siren">
        <SirenIcon />
      </span>
      <h1 ref={heading} tabIndex={-1} className="sign">
        {practice('putAway')}
      </h1>
      <p className="body">{stop('emergency')}</p>
      <div className="visit-call">
        <Button
          control={control('landing.call')}
          kind="final"
          className="w-full"
          label={practice('call')}
          href="tel:112"
        />
      </div>
      {/* A laptop may not be able to call. */}
      <p className="sign visit-call-large">{practice('call')}</p>
    </>
  ) : (
    <h1 ref={heading} tabIndex={-1} className="body">
      {stop('abuse')}
    </h1>
  );
  return (
    <main className="landing-stopped wall-soft" data-theme="day">
      {body}
      <Button control={control('landing.again')} kind="text" label={t('again')} onClick={onAgain} />
      <DemoLabel />
    </main>
  );
}
