'use client';
import type { Evidence } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, Notice } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { lazy, type ReactNode, Suspense, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { useWhen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { Conversation } from './conversation.tsx';
import { evidence, evidenceKey, firstName, fromOf, type Goal, goalsOf, queue, REVIEW, withFrom } from './data.ts';
import { FirstScores } from './first-scores.tsx';
import { Goals } from './goals.tsx';
import { useSay } from './said.tsx';

const CommentDialog = lazy(() => import('./comment-dialog.tsx'));
const OverrideDialog = lazy(() => import('./override-dialog.tsx'));
const FinishDialog = lazy(() => import('./finish-dialog.tsx'));

/** The screen Review. */
export default function OneReview({ id }: { id: string }) {
  return <Gate query={useQuery(evidence(useMe(), id))}>{(one) => <Shown key={id} id={id} one={one} />}</Gate>;
}

/** The visits before and after this one, in the list it was opened from. */
function useAround(id: string) {
  const from = fromOf(useSearchParams());
  const { data: all = [] } = useQuery(queue(useMe(), from.show, from.batchId));
  const at = all.findIndex(({ attemptId }) => attemptId === id);
  const pageOf = (n: number) => {
    const line = all[n];
    return line && line.attemptId !== id ? withFrom(`/review/${line.attemptId}`, from) : undefined;
  };
  const other = all.findIndex(({ attemptId }) => attemptId !== id);
  return {
    ...{ back: withFrom('/review', from), n: at + 1, all: all.length },
    ...{ previous: at > 0 ? pageOf(at - 1) : undefined, next: pageOf(at + 1) },
    // Where a trainer goes on after this one: the next, or else the first that is left.
    onward: pageOf(at + 1) ?? pageOf(other),
  };
}

function Shown({ id, one }: { id: string; one: Evidence }) {
  const t = useTranslations('review');
  const me = useMe();
  const data = useQueryClient();
  const when = useWhen();
  const around = useAround(id);
  const { visit, safety = [], perhapsUnsafe = [], reviewed, status, scoresNeeded } = one;
  const name = firstName(visit.trainee.name);
  const [turn, setTurn] = useState(safety[0]?.turn ?? perhapsUnsafe[0]?.turn);
  const [about, setAbout] = useState<{ turn: number | undefined }>();
  // What somebody began to write stays, also when the box is closed.
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const isOver = visit.status === 'stopped' || visit.status === 'abandoned';
  const canChange = !isOver && !reviewed;
  const goTo = (n: number) => {
    setTurn(n);
    const place = document.getElementById(`turn-${n}`);
    place?.scrollIntoView({ block: 'center' });
    place?.querySelector('button')?.focus({ preventScroll: true });
  };
  const key = String(about?.turn ?? 'all');
  const [change, setChange] = useState<string>();
  const [isEnding, setEnding] = useState(false);
  const noted = useRef<{ id: string; text: string }>(undefined);
  const [isScored, setScored] = useState(false);
  const router = useRouter();
  const say = useSay();
  const changing = goalsOf(one).find(({ criterionId }) => criterionId === change);
  const save = (saved: Evidence | undefined) => {
    if (saved) data.setQueryData(evidenceKey(me, id), saved);
    // Asked for once more too: only what somebody has opened as it is now can be marked together with others.
    void data.invalidateQueries({ queryKey: REVIEW });
  };
  const again = () => void data.invalidateQueries({ queryKey: evidenceKey(me, id) });
  const onDone = () => {
    const to = around.onward ?? around.back;
    say(t('done', { name }), to.split('?')[0] ?? to);
    router.push(to);
    void data.invalidateQueries({ queryKey: REVIEW });
  };
  const act = ({ criterionId, text }: Goal) => (
    <p>
      <Button
        control={control('review.change', criterionId)}
        kind="text"
        label={t('changeOne', { goal: text })}
        shown={t('change')}
        onClick={() => setChange(criterionId)}
      />
    </p>
  );
  return (
    <>
      <p className="crumb flex gap-2">
        <Button control={control('review.back')} kind="text" label={t('title')} href={around.back} />
        {around.n > 0 && <span className="self-center">{t('place', { n: around.n, all: around.all })}</span>}
      </p>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="title wrap-anywhere">
          {scoresNeeded
            ? t('first', { name: visit.trainee.name })
            : t('named', { name: visit.trainee.name, title: visit.title })}
        </h1>
        <Tries visit={visit} />
      </div>
      {scoresNeeded && <p className="review-why">{t('firstWhy')}</p>}
      {reviewed && <p>{t('reviewedBy', { name: reviewed.by.name, when: when(reviewed.at) })}</p>}
      {isOver && <p>{t(visit.status === 'stopped' ? 'stopped' : 'abandoned', { name })}</p>}
      {one.contentSuspended && <p>{t('paused')}</p>}
      <div role="status" className="empty:hidden">
        {status === 'preparing' && <p>{t('preparing')}</p>}
        {status === 'partial' && !scoresNeeded && <p>{t('partial')}</p>}
      </div>
      {safety.map(({ turn: n, text }) => (
        <Notice
          key={`${n} ${text}`}
          safety
          title={t('lookFirst', { n })}
          action={{ control: control('review.goTo', String(n)), label: t('goTo', { n }), onClick: () => goTo(n) }}
        >
          <span lang={visit.language}>{text}</span>
        </Notice>
      ))}
      {perhapsUnsafe.map(({ turn: n, text }) => (
        <Notice
          key={`${n} ${text}`}
          title={t('perhaps', { n })}
          action={{ control: control('review.goTo', String(n)), label: t('goTo', { n }), onClick: () => goTo(n) }}
        >
          <span lang={visit.language}>{text}</span>
        </Notice>
      ))}
      <div className="cols-side">
        <Conversation
          evidence={one}
          open={turn}
          onOpen={setTurn}
          onComment={canChange ? (n) => setAbout({ turn: n }) : undefined}
        />
        <aside className="review-side">
          {scoresNeeded ? (
            <FirstScores
              id={id}
              evidence={one}
              onSaved={(saved) => {
                setScored(true);
                save(saved);
              }}
              onKnown={again}
            />
          ) : (
            <Goals evidence={one} act={canChange ? act : undefined} isNew={isScored} />
          )}
          <Rest one={one} />
          <div className="flex flex-wrap gap-3">
            {canChange && !scoresNeeded && status !== 'preparing' && (
              <Button control={control('review.finish')} label={t('mark')} onClick={() => setEnding(true)} />
            )}
            {around.previous && (
              <Button control={control('review.previous')} kind="paper" label={t('previous')} href={around.previous} />
            )}
            {around.next && (
              <Button control={control('review.next')} kind="paper" label={t('next')} href={around.next} />
            )}
          </div>
        </aside>
      </div>
      <Versions one={one} />
      {changing && (
        <Suspense>
          <OverrideDialog
            {...{ id, evidence: one, goal: changing }}
            onDone={(saved) => {
              save(saved);
              setChange(undefined);
            }}
            onBehind={again}
            onClose={() => setChange(undefined)}
          />
        </Suspense>
      )}
      {isEnding && (
        <Suspense>
          <FinishDialog
            {...{ id, evidence: one }}
            note={texts.end ?? ''}
            onNote={(text) => setTexts({ ...texts, end: text })}
            noted={noted}
            onDone={onDone}
            onBehind={again}
            onClose={() => setEnding(false)}
          />
        </Suspense>
      )}
      {about && (
        <Suspense>
          <CommentDialog
            attemptId={id}
            trainee={visit.trainee.name}
            turn={about.turn}
            text={texts[key] ?? ''}
            onText={(text) => setTexts({ ...texts, [key]: text })}
            onSaved={save}
            onClose={() => setAbout(undefined)}
          />
        </Suspense>
      )}
    </>
  );
}

/** "Independent, second of 3 tries", and how often they had practised it. Never what they said then. */
function Tries({ visit }: { visit: Evidence['visit'] }) {
  const t = useTranslations('review');
  const { kind, mode, nth, tries, freeTries = 0 } = visit;
  const which = nth === undefined ? undefined : tries === undefined ? t('nth', { nth }) : t('nthOf', { nth, tries });
  return (
    <span className="small soft">
      {[kind === 'free' ? t('free') : t(mode), which].filter(Boolean).join(', ')}
      {freeTries > 0 && `. ${t('freeTries', { n: freeTries })}`}
    </span>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section data-private="">
    <h2 className="heading">{title}</h2>
    {children}
  </section>
);

/** What else a trainer should know: what the trainee was told, thinks of it, and never found out. */
function Rest({ one }: { one: Evidence }) {
  const t = useTranslations('review');
  const rating = useTranslations('after.rating');
  const { visit, points = [], selfRating, factsNeverFound = [], comments } = one;
  const name = firstName(visit.trainee.name);
  const whole = comments.filter(({ turn }) => turn === undefined);
  return (
    <>
      {points.length > 0 && (
        <Part title={t('toWorkOn', { name })}>
          <ul className="list">
            {points.map(({ id, turn, title }) => (
              <li key={id}>
                <span>
                  <span lang={visit.language}>{title}</span>
                  <span className="small soft block">{t('turn', { n: turn })}</span>
                </span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {selfRating && (
        <Part title={t('ownView', { name })}>
          <p>
            {rating(`r${selfRating.answer as 1}`)}
            {selfRating.note && `. “${selfRating.note}”`}
          </p>
        </Part>
      )}
      {factsNeverFound.length > 0 && (
        <Part title={t('neverFound')}>
          <ul className="list" lang={visit.language}>
            {factsNeverFound.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
          <p className="small soft">{t('neverFoundSays', { name })}</p>
        </Part>
      )}
      {whole.length > 0 && (
        <Part title={t('comments')}>
          {whole.map(({ id, by, text }) => (
            <p key={id}>{t('commentBy', { who: by.name, text })}</p>
          ))}
        </Part>
      )}
    </>
  );
}

function Versions({ one }: { one: Evidence }) {
  const t = useTranslations('review');
  const { scenario, engine, models, prompts } = one.versions;
  return (
    <p className="small soft">
      {t('versions', { n: scenario, engine })}
      {models?.feedback && ` ${t('models', { model: models.feedback, prompt: prompts?.feedback ?? '' })}`}
    </p>
  );
}
