'use client';
import type { Evidence } from '@caresim/contracts';
import { CheckIcon, CircleDotIcon, CircleHelpIcon, CircleIcon, Tag } from '@caresim/ui';
import { type ReactNode, useEffect, useRef } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { firstName, type Goal, goalsOf } from './data.ts';

export type Result = NonNullable<Goal['now']>['result'];
/** Those that a trainer can give. The two others only say that a goal did not come up. */
export const RESULTS = [
  'shown',
  'partly_shown',
  'not_shown',
  'not_enough_evidence',
] as const satisfies readonly Result[];
const ICONS: Record<Result, typeof CheckIcon> = {
  shown: CheckIcon,
  partly_shown: CircleDotIcon,
  not_shown: CircleIcon,
  not_observed: CircleIcon,
  not_enough_evidence: CircleHelpIcon,
  not_applicable: CircleIcon,
};

export function ResultTag({ result }: { result: Result | undefined }) {
  const t = useTranslations('review');
  if (!result) return <Tag icon={CircleHelpIcon}>{t('notJudged')}</Tag>;
  return <Tag icon={ICONS[result]}>{t(`result.${result}`)}</Tag>;
}

type GoalsProps = {
  evidence: Evidence;
  act?: ((goal: Goal) => ReactNode) | undefined;
  /** It has just taken the place of the form that had the focus. */
  isNew?: boolean;
};
/** The result of every goal. A trainer's stands beside the first one, and never in its place (INV-12). */
export function Goals({ evidence, act, isNew = false }: GoalsProps) {
  const t = useTranslations('review');
  const format = useFormatter();
  const { overrides, disagreements, visit, scores } = evidence;
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isNew) head.current?.focus();
  }, [isNew]);
  return (
    <section>
      <h2 ref={head} tabIndex={-1} className="heading">
        {t('goals')}
      </h2>
      <ul className="list">
        {goalsOf(evidence).map((goal) => {
          const { criterionId, text, official, now } = goal;
          const turns = [...new Set(now?.evidence.map(({ turn }) => turn))];
          const where = turns.length > 0 && t('turns', { count: turns.length, list: format.list(turns.map(String)) });
          const yours = scores?.results.find((one) => one.criterionId === criterionId)?.result;
          const first = now?.source === 'trainer' ? now.aiResult : now?.result;
          const changes = overrides.filter((one) => one.criterionId === criterionId);
          return (
            <li key={criterionId} className="review-goal">
              <div data-private="">
                {disagreements
                  .filter(({ about }) => 'criterionId' in about && about.criterionId === criterionId)
                  .map(({ id, note }) => (
                    <p key={id} className="review-against">
                      {t('disagrees', { name: firstName(visit.trainee.name), note })}
                    </p>
                  ))}
              </div>
              <div className="review-goal-line">
                <span>
                  <b data-private="">{text}</b>
                  <span className="small soft block">
                    {t(official ? 'official' : 'centre')}
                    {where && `. ${where}`}
                  </span>
                </span>
                <ResultTag result={now?.result} />
              </div>
              {yours && (
                <p className="small">
                  {first === undefined
                    ? t('youAlone', { yours: t(`result.${yours}`) })
                    : t(first === yours ? 'youSaid' : 'youDiffer', {
                        yours: t(`result.${yours}`),
                        ai: t(`result.${first}`),
                      })}
                </p>
              )}
              {changes.map(({ id, ai, by, reason }) => (
                <p key={id} className="small" data-private="">
                  {ai === undefined
                    ? t('aiSilent', { who: by.name, reason })
                    : t('aiSaid', { result: t(`result.${ai}`), who: by.name, reason })}
                </p>
              ))}
              {act?.(goal)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
