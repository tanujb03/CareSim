'use client';
import type { AnswerOf, Evidence } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, PickOne } from '@caresim/ui';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { useSend } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { RESULTS, type Result } from './goals.tsx';
import { useRefused } from './refused.ts';

type FirstScoresProps = {
  id: string;
  evidence: Evidence;
  onSaved: (evidence: AnswerOf<'review.scores'>) => void;
  /** Somebody else has scored it, or it is reviewed already. */
  onKnown: () => void;
};

/** The screen ReviewFirst: the trainer's own results, before anything says what the AI thinks (SDD 11.4). */
export function FirstScores({ id, evidence, onSaved, onKnown }: FirstScoresProps) {
  const t = useTranslations('review');
  const problem = useProblem();
  const refused = useRefused('');
  const send = useSend();
  const { goals } = evidence;
  const [given, setGiven] = useState<Readonly<Record<string, Result>>>({});
  const results = goals.flatMap(({ criterionId }) => {
    const result = given[criterionId];
    return result ? [{ criterionId, result }] : [];
  });
  const left = goals.length - results.length;
  const { run, busy, error } = useAction(async () => {
    try {
      onSaved(await send('review.scores', { params: { id }, body: { results } }));
    } catch (failed) {
      onKnown();
      throw failed;
    }
  });
  const missing = left > 0 ? t('firstLeft', { n: left }) : undefined;
  return (
    <form
      className="review-scores"
      data-private=""
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (left === 0) void run();
      }}
    >
      {goals.map(({ criterionId, text }) => (
        <PickOne
          key={criterionId}
          control={control('scores.result', criterionId)}
          label={text}
          options={RESULTS.map((value) => ({ value, label: t(`result.${value}`) }))}
          value={given[criterionId] ?? ''}
          onChange={(result) => setGiven({ ...given, [criterionId]: result as Result })}
        />
      ))}
      <p>
        <Button control={control('scores.save')} type="submit" label={t('firstSave')} disabledWhy={missing} />
      </p>
      <p className="small soft" role="status">
        {missing}
      </p>
      {error !== undefined && <p role="alert">{refused(error) ?? problem(error)}</p>}
    </form>
  );
}
