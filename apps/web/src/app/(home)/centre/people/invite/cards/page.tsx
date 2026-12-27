'use client';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { type Card, cardsOf } from '../../../../../../api/cards.ts';
import { useMe } from '../../../../../../api/data.ts';
import { useAskOnce } from '../../../../../../centre/leave.ts';
import { spaced } from '../../../../../../centre/person.ts';

const LeaveDialog = lazy(() => import('../../../../../../centre/leave-dialog.tsx'));

const ON_A_SHEET = 4;
const sheetsOf = (cards: Card[]): Card[][] =>
  Array.from({ length: Math.ceil(cards.length / ON_A_SHEET) }, (_, i) =>
    cards.slice(i * ON_A_SHEET, (i + 1) * ON_A_SHEET),
  );

/** The screen InviteCodes. */
export default function Page() {
  const mine = cardsOf(useMe());
  const memory = useQueryClient();
  const { data } = useQuery(mine);
  if (!data || data.lost) return <Gone lost={data?.lost ?? false} />;
  return <Cards cards={data.cards} onLeave={() => memory.removeQueries({ queryKey: mine.queryKey })} />;
}

/** "onLeave": somebody is done with them, so not even the Back button brings them again. */
function Cards({ cards, onLeave }: { cards: Card[]; onLeave: () => void }) {
  const t = useTranslations('cards');
  const [printed, setPrinted] = useState(false);
  const { asking, answer } = useAskOnce(!printed);
  useEffect(() => {
    // Also when somebody prints with the keys of the browser.
    const onPrint = () => setPrinted(true);
    window.addEventListener('beforeprint', onPrint);
    return () => window.removeEventListener('beforeprint', onPrint);
  }, []);
  return (
    <div className="wide">
      <h1 className="title no-print">{t('title', { count: cards.length })}</h1>
      <p className="body no-print">{t('once')}</p>
      <div className="cards" data-private="">
        {sheetsOf(cards).map((sheet) => (
          <div key={sheet[0]?.id} className="card-sheet">
            {sheet.map(({ id, name, login, code }) => (
              <section key={id} className="paper sign-in-card">
                <h2 className="heading">{name}</h2>
                <p>
                  {t('id')} <b>{login}</b>
                </p>
                <p>
                  {t('code')} <b>{spaced(code)}</b>
                </p>
                <p className="small soft">{t('how', { address: location.host })}</p>
                <p className="print-only">{t('printed')}</p>
              </section>
            ))}
          </div>
        ))}
      </div>
      <div className="no-print flex flex-wrap gap-3">
        <Button control={control('cards.print')} label={t('print')} onClick={() => window.print()} />
        <Button
          control={control('cards.done')}
          kind="paper"
          label={t('done')}
          href="/centre/people"
          onClick={onLeave}
        />
      </div>
      {asking && (
        <Suspense>
          <LeaveDialog
            onAnswer={(leave) => {
              if (leave) onLeave();
              answer(leave);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Loaded again, or opened by itself: the codes were in memory only. */
function Gone({ lost }: { lost: boolean }) {
  const t = useTranslations('cards');
  return (
    <div className="grid content-start justify-items-start gap-4">
      <h1 className="title">{t(lost ? 'lostTitle' : 'goneTitle')}</h1>
      <p>{t(lost ? 'lost' : 'gone')}</p>
      <Button control={control('cards.toPeople')} label={t('toPeople')} href="/centre/people" />
    </div>
  );
}
