'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';

/** From the screen "Waking": nothing under 1 second, the lamp alone until 5, then what is really going on. */
const SHOWS = { lamp: 1000, page: 5000 };

export function Waking() {
  const t = useTranslations('waking');
  const [stage, setStage] = useState<'nothing' | 'lamp' | 'page'>('nothing');
  useEffect(() => {
    const lamp = setTimeout(() => setStage('lamp'), SHOWS.lamp);
    const page = setTimeout(() => setStage('page'), SHOWS.page);
    return () => {
      clearTimeout(lamp);
      clearTimeout(page);
    };
  }, []);
  // The status is there from the start, so that a screen reader notices when words arrive in it.
  return (
    <div role="status" className="grid content-start justify-items-start gap-4 px-4 pt-[25vh]" data-stage={stage}>
      {stage !== 'nothing' && <span className="clay diya" />}
      {stage === 'page' && (
        <>
          <h1 className="title">{t('title')}</h1>
          <p className="body">{t('body')}</p>
        </>
      )}
    </div>
  );
}
