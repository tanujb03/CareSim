'use client';
import type { Evidence } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, useControl } from '@caresim/ui';
import { type ReactNode, useCallback } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { firstName } from './data.ts';

type Turn = Evidence['turns'][number];

/** What was noticed in one turn, in words. An event that an author made has no name here, so it is only said to be one. */
function useNoticed(): (events: NonNullable<Turn['events']>) => string {
  const t = useTranslations('review');
  const format = useFormatter();
  return useCallback(
    (events) => {
      const all = events.map(({ event, certainty }) => {
        const what = t.has(`did.${event as 'greeted'}`) ? t(`did.${event as 'greeted'}`) : t('own');
        return certainty === 'uncertain' ? t('unsure', { what }) : what;
      });
      return format.list([...new Set(all)]);
    },
    [t, format],
  );
}

type ConversationProps = {
  evidence: Evidence;
  /** The turn that is looked at now. */
  open: number | undefined;
  onOpen: (turn: number) => void;
  /** Missing: nothing can be added to this review. */
  onComment?: ((turn: number | undefined) => void) | undefined;
};

/** What was said, turn by turn, with what was noticed in each and what it did to the trust. */
export function Conversation({ evidence, open, onOpen, onComment }: ConversationProps) {
  const t = useTranslations('review');
  return (
    <section data-private="">
      <h2 className="heading">{t('talk')}</h2>
      <ol className="review-turns">
        {evidence.turns.map((turn) => (
          <OneTurn key={turn.turnId} {...{ turn, evidence }} isOpen={turn.n === open} onOpen={() => onOpen(turn.n)}>
            {turn.n === open && onComment && (
              <p>
                <Button
                  control={control('review.comment', String(turn.n))}
                  kind="text"
                  label={t('comment')}
                  onClick={() => onComment(turn.n)}
                />
              </p>
            )}
          </OneTurn>
        ))}
      </ol>
      {onComment && (
        <p className="pt-3">
          <Button
            control={control('review.comment', 'all')}
            kind="text"
            label={t('commentAll')}
            onClick={() => onComment(undefined)}
          />
        </p>
      )}
    </section>
  );
}

type OneTurnProps = { turn: Turn; evidence: Evidence; isOpen: boolean; onOpen: () => void; children: ReactNode };
function OneTurn({ turn, evidence, isOpen, onOpen, children }: OneTurnProps) {
  const t = useTranslations('review');
  const flowers = useTranslations('ui.garland');
  const noticed = useNoticed();
  const { n, text, wordsNotKept, events = [], reply } = turn;
  const { language, trainee } = evidence.visit;
  const flower = evidence.garland?.[n - 1];
  const trust = evidence.trust?.find((one) => one.turn === n);
  const label = flower ? flowers(flower, { turn: n }) : t('turn', { n });
  const registered = useControl(control('review.turn', String(n)), { label, kind: 'list item' });
  const about = evidence.disagreements.filter((one) => 'pointId' in one.about && pointAt(one.about.pointId) === n);
  function pointAt(id: string) {
    return evidence.points?.find((point) => point.id === id)?.turn;
  }
  return (
    <li id={`turn-${n}`} className={isOpen ? 'is-open' : undefined}>
      <button {...registered} type="button" aria-label={label} aria-pressed={isOpen} onClick={onOpen}>
        {flower && <span className={`clay flower flower--${flower} review-flower`} />}
        <span aria-hidden="true">{n}</span>
      </button>
      <div className="review-said">
        {/* What the trainee says against it stands before what it is about. */}
        {about.map(({ id, note }) => (
          <p key={id} className="review-against">
            {t('disagrees', { name: firstName(trainee.name), note })}
          </p>
        ))}
        {text !== undefined && (
          <p className="quote" lang={language}>
            {text}
          </p>
        )}
        {text === undefined && <p className="soft">{t(wordsNotKept ? 'notKept' : 'noWords')}</p>}
        {reply && (
          <p className="soft" lang={reply.language}>
            “{reply.text}”
          </p>
        )}
        <p className="small soft">
          {events.length > 0 && <>{t('noticed', { what: noticed(events) })} </>}
          {trust && (trust.before === trust.after ? t('trustSame') : t('trust', trust))}
        </p>
        {evidence.comments
          .filter((one) => one.turn === n)
          .map(({ id, by, text: words }) => (
            <p key={id}>{t('commentBy', { who: by.name, text: words })}</p>
          ))}
        {children}
      </div>
    </li>
  );
}
