'use client';
import type { Debrief } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import {
  ArrowLeftIcon,
  Button,
  DebriefPoint,
  DemoLabel,
  Garland,
  NoBetterPath,
  Notice,
  SpokenLine,
  UserRoundCheckIcon,
} from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { Disagree } from './disagree.tsx';
import { feedbackKey } from './feedback.ts';
import { flowerThen, OtherPath, TrustWent } from './other-path.tsx';
import { Exchange, Said } from './said.tsx';
import { nameOf } from './scene.ts';
import type { Attempt } from './visit.ts';
import { useWayOut } from './way-out.ts';

type Point = Debrief['points'][number];
type FeedbackProps = { attempt: Attempt; feedback: Debrief };

/** What the visit showed, with the garland as the way in (screens Debrief and PathNotTaken). */
export default function Feedback({ attempt, feedback }: FeedbackProps) {
  const after = `/visit/${attempt.id}/after`;
  const path = usePathname();
  const { pathNotTaken } = feedback;
  const isPath = path === `${after}/path`;
  // The thread draws itself once. Whoever comes back from the other page finds it as it was.
  const [isDrawn, setDrawn] = useState(isPath);
  const [turn, setTurn] = useState<number>();
  const [pointId, setPointId] = useState<string>();
  useEffect(() => {
    if (isPath && !pathNotTaken) window.history.replaceState(null, '', after);
  }, [isPath, pathNotTaken, after]);
  if (isPath && pathNotTaken)
    return (
      <OtherPath
        attempt={attempt}
        path={pathNotTaken}
        // Opened by its own address, there is nothing behind it to go back to.
        onBack={() => (isDrawn && window.history.state?.fromFeedback ? window.history.back() : go(after))}
      />
    );
  return (
    <Page
      {...{ attempt, feedback, turn, pointId }}
      isNew={!isDrawn}
      onTurn={setTurn}
      onPoint={setPointId}
      onCompare={() => {
        setDrawn(true);
        window.history.pushState({ fromFeedback: true }, '', `${after}/path`);
      }}
    />
  );
}
const go = (address: string) => window.history.replaceState(null, '', address);

type PageProps = FeedbackProps & {
  turn: number | undefined;
  pointId: string | undefined;
  isNew: boolean;
  onTurn: (turn: number | undefined) => void;
  onPoint: (id: string) => void;
  onCompare: () => void;
};

/** In the order of design 11.3. */
function Page({ attempt, feedback, turn, pointId, isNew, onTurn, onPoint, onCompare }: PageProps) {
  const t = useTranslations('feedback');
  const after = useTranslations('after');
  const path = useTranslations('ui.path');
  const format = useFormatter();
  const heading = useRef<HTMLHeadingElement>(null);
  const compare = useRef<HTMLButtonElement>(null);
  // Whoever comes back from the two paths goes on where they were.
  const start = useRef(isNew ? heading : compare);
  useEffect(() => start.current.current?.focus(), []);
  const work = useRef<HTMLElement>(null);
  const isSent = useRef(false);
  const way = useWayOut(attempt);
  const me = useMe();
  const data = useQueryClient();
  const [isReading, setReading] = useState(false);
  const [about, setAbout] = useState<Point>();
  // What they began to write about a point stays until it is sent.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const { language, ending, garland = [], trainers = [] } = attempt;
  const { points, wentWell, safety, pathNotTaken, disagreements, reviewed, trainerNotes } = feedback;
  const names = trainers.length > 0 ? format.list(trainers, { type: 'disjunction' }) : undefined;
  const checked = reviewed
    ? t('reviewed', { name: reviewed.by.name })
    : names === undefined
      ? t('nobody')
      : t('notReviewed', { names });
  const at = Math.max(
    0,
    points.findIndex(({ id }) => id === pointId),
  );
  const point = points[at];
  const hasDisagreed = (id: string) => disagreements.some((one) => 'pointId' in one.about && one.about.pointId === id);
  const moments = pathNotTaken && 'moments' in pathNotTaken ? pathNotTaken.moments : [];

  /** A flower opens its moment, and what there is to say about it. Pressed again, it closes. */
  const onOpen = (pressed: number) => {
    onTurn(pressed === turn ? undefined : pressed);
    const its = points.find((one) => one.turn === pressed);
    if (its) onPoint(its.id);
  };
  const onNext = () => {
    const next = points[(at + 1) % points.length];
    if (!next) return;
    onTurn(undefined);
    onPoint(next.id);
  };

  return (
    <div className="feedback">
      <div className="flex items-center gap-3">
        <Button
          control={control('feedback.back')}
          kind="paper"
          icon={ArrowLeftIcon}
          iconOnly
          label={way.label ?? t('back')}
          href={way.href}
        />
        <p className="body soft">{t('turns', { name: nameOf(attempt), n: attempt.n })}</p>
      </div>
      <h1 ref={heading} tabIndex={-1} className="sign" lang={ending === undefined ? undefined : language}>
        {ending ?? after('youEnded')}
      </h1>
      <div className="feedback-garland">
        <Garland
          flowers={garland}
          label={path('yours')}
          open={turn}
          marked={point?.turn}
          press={{ control: control('feedback.flower'), onOpen }}
          drawing={isNew}
        />
      </div>
      <div className="feedback-moment" role="status">
        {turn !== undefined && <Moment attempt={attempt} n={turn} />}
      </div>
      <p className="reviewed">
        <UserRoundCheckIcon />
        {checked}
      </p>
      <DemoLabel />
      {feedback.contentSuspended && <p className="body">{t('paused')}</p>}
      {trainerNotes.map(({ id, text }) => (
        <div key={id} className="feedback-note">
          <SpokenLine who={reviewed?.by.name ?? ''} words={text} lang={language} />
        </div>
      ))}
      <div className="feedback-cols">
        <div className="feedback-part">
          {wentWell.length > 0 && (
            <section className="feedback-part">
              <h2 className="title">{t('well')}</h2>
              <ul className="list">
                {wentWell.map(({ turn: n, text }) => (
                  <li key={`${n} ${text}`}>
                    <span className={`clay flower flower--${garland[n - 1] ?? 'half'}`} />
                    <span>
                      <span lang={language}>{text}</span>
                      <span className="small soft block">{t('turn', { n })}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {safety.length > 0 && (
            <Notice safety title={t('unsafe')}>
              {safety.map(({ turn: n, quote, text }) => (
                <span key={`${n} ${text} ${quote}`} className="block">
                  {t('turn', { n })}
                  {quote !== undefined && (
                    <span className="quote block" lang={language}>
                      {quote}
                    </span>
                  )}
                  <span className="block" lang={language}>
                    {text}
                  </span>
                </span>
              ))}
            </Notice>
          )}
          {point && (
            <section className="feedback-part" ref={work}>
              <h2 className="title" tabIndex={-1}>
                {t('next')}
              </h2>
              <DebriefPoint
                title={point.title}
                lang={language}
                said={{ words: point.quote, lang: language }}
                better={betterOf(point, language)}
                why={point.why}
                reviewed={checked}
                disagree={
                  // Whoever only tried a version is its judge themselves.
                  attempt.kind === 'preview'
                    ? undefined
                    : {
                        control: control('feedback.disagree'),
                        onPress: () => {
                          isSent.current = false;
                          setAbout(point);
                        },
                      }
                }
                disagreed={
                  hasDisagreed(point.id)
                    ? names === undefined
                      ? t('disagreedAlone')
                      : t(reviewed ? 'disagreedLater' : 'disagreed', { names })
                    : undefined
                }
              />
              {points.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="small soft" role="status">
                    {t('count', { n: at + 1, all: points.length })}
                  </span>
                  <Button control={control('feedback.next')} kind="text" label={t('nextPoint')} onClick={onNext} />
                </div>
              )}
            </section>
          )}
          <div role="status">{feedback.status === 'partial' && <p className="body">{t('partial')}</p>}</div>
          {feedback.missedSomething && <p className="body">{t('missed')}</p>}
          <Changed criteria={feedback.criteria} language={language} />
        </div>
        {pathNotTaken && (
          <section className="feedback-part">
            <h2 className="title">{t('path')}</h2>
            {'nothingBetter' in pathNotTaken && <NoBetterPath />}
            {moments.map((moment) => (
              <div key={moment.turn} className="feedback-part">
                <div className="feedback-pale">
                  {moment.betterText !== undefined && (
                    <h3 className="heading" lang={language}>
                      {moment.betterText}
                    </h3>
                  )}
                  <Garland
                    pale
                    flowers={[...garland.slice(0, moment.turn - 1), flowerThen(moment)]}
                    label={moment.betterText ?? t('path')}
                    marked={moment.turn}
                  />
                </div>
                <p className="body">
                  {t('turn', { n: moment.turn })}. <TrustWent moment={moment} />{' '}
                  <TrustWent moment={moment} could="it" />
                </p>
              </div>
            ))}
            {moments.length > 0 && (
              <Button
                ref={compare}
                control={control('feedback.compare')}
                kind="paper"
                label={t('compare')}
                onClick={onCompare}
              />
            )}
          </section>
        )}
      </div>
      <div>
        <Button
          control={control('after.read')}
          kind="paper"
          label={after('read')}
          expanded={isReading}
          onClick={() => setReading(!isReading)}
        />
      </div>
      {isReading && <Said attempt={attempt} />}
      {about && (
        <Disagree
          attemptId={attempt.id}
          point={about}
          language={language}
          names={names}
          isReviewed={reviewed !== undefined}
          note={drafts[about.id] ?? ''}
          onNote={(note) => setDrafts({ ...drafts, [about.id]: note })}
          onSent={(saved) => {
            isSent.current = true;
            data.setQueryData(feedbackKey(me, attempt.id), saved);
          }}
          onKnown={() => data.invalidateQueries({ queryKey: feedbackKey(me, attempt.id) })}
          onClose={() => setAbout(undefined)}
          // The button goes once it is sent.
          returnTo={() => work.current?.querySelector<HTMLElement>(isSent.current ? 'h2' : '.point-acts button')}
        />
      )}
    </div>
  );
}

/** What the trainer sees differently, each with the first result beside it and the reason (INV-12). No other goal is here. */
function Changed({ criteria, language }: { criteria: Debrief['criteria']; language: string }) {
  const t = useTranslations('feedback');
  const results = useTranslations('review.whole');
  const changed = criteria.filter(({ source }) => source === 'trainer');
  if (changed.length === 0) return null;
  return (
    <section className="feedback-part">
      <h2 className="title">{t('changed')}</h2>
      <ul className="list">
        {changed.map(({ criterionId, text, result, aiResult, reason }) => (
          <li key={criterionId}>
            <span className="min-w-0">
              <span lang={language}>{text}</span>
              <span className="block">{t.rich('now', { result: results(result), b: (words) => <b>{words}</b> })}</span>
              {reason !== undefined && (
                <span lang={language} className="wrap-anywhere block">
                  “{reason}”
                </span>
              )}
              <span className="small soft block">
                {aiResult === undefined ? t('firstNone') : t('first', { result: results(aiResult) })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A line to say, or else what to do. The heading of some points says that already. */
function betterOf({ title, better, instead }: Point, lang: string) {
  if (better !== undefined) return { words: better, lang, isLine: true };
  if (instead === undefined || title.includes(instead)) return undefined;
  return { words: instead, lang, isLine: false };
}

/** One turn: what was said and done, and the answer. */
function Moment({ attempt, n }: { attempt: Attempt; n: number }) {
  const t = useTranslations('feedback');
  const flowers = useTranslations('ui.garland');
  const found = attempt.turns.find((one) => one.n === n);
  const flower = attempt.garland?.[n - 1];
  if (!found || !flower) return null;
  return (
    <>
      <h2 className="heading">{flowers(flower, { turn: n })}</h2>
      {found.body?.map(({ event }) => (
        <p key={event} className="cue">
          {t(`moves.${event}`)}
        </p>
      ))}
      {found.wordsNotKept && <p className="body">{t('notKept')}</p>}
      <Exchange attempt={attempt} text={found.text} reply={found.reply} />
      {/* Even in silence the engine sees something. Nothing at all means that something was held back. */}
      {found.events?.length === 0 && <p className="body">{t('missedInTurn')}</p>}
    </>
  );
}
