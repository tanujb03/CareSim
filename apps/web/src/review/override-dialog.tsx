'use client';
import { type Evidence, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, OpenDialog, PickOne, TextField } from '@caresim/ui';
import { useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { useCritical } from '../api/critical.ts';
import { newId } from '../api/new-id.ts';
import { StandingWords } from '../centre/standing.tsx';
import { firstName, type Goal } from './data.ts';
import { RESULTS, type Result } from './goals.tsx';
import { isBehind, useRefused } from './refused.ts';

type OverrideDialogProps = {
  id: string;
  evidence: Evidence;
  goal: Goal;
  /** Without an answer: it was done, but the page has to ask what it looks like now. */
  onDone: (evidence: Evidence | undefined) => void;
  /** Something was added meanwhile. The page asks for it. */
  onBehind: () => void;
  onClose: () => void;
};

/** Which turns somebody wrote, such as "2, 4". Undefined: this is no list of numbers. */
export function turnsIn(typed: string): number[] | undefined {
  const parts = typed.split(/[\s,.;]+/).filter((part) => part !== '');
  return parts.every((part) => /^\d{1,3}$/.test(part)) ? [...new Set(parts.map(Number))] : undefined;
}

/** The screen Override. A new result stands beside the first one, with its reason (INV-10, INV-12). */
export default function OverrideDialog({ id, evidence, goal, onDone, onBehind, onClose }: OverrideDialogProps) {
  const t = useTranslations('review');
  const general = useTranslations('errors');
  const format = useFormatter();
  const { rev, visit, turns } = evidence;
  const name = firstName(visit.trainee.name);
  const refusedWords = useRefused(name);
  const { criterionId, text, now } = goal;
  const ai = now?.source === 'trainer' ? now.aiResult : now?.result;
  const shownIn = [...new Set(now?.evidence.map(({ turn }) => turn))];
  const [result, setResult] = useState<Result>();
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  const evidenceTurns = turnsIn(typed);
  const isStrange = !evidenceTurns?.every((n) => turns.some((turn) => turn.n === n));
  // The same again is the same step. With other contents it is another one.
  const asked = useRef<{ id: string; same: string }>(undefined);
  const { press, standing, busy } = useCritical('review.override', {
    done: onDone,
    look: async ({ body }) =>
      (await call('review.get', { params: { id } })).overrides.some((one) => one.id === body.id),
  });
  const error = standing.at === 'refused' ? standing.error : undefined;
  const words = { rev, criterionId, reason: reason.trim(), evidence: evidenceTurns ?? [] };
  const bold = { b: (inside: React.ReactNode) => <b>{inside}</b> };
  const send = async (click: Event) => {
    setTried(true);
    if (!result || words.reason === '' || isStrange || busy) return;
    const same = JSON.stringify([result, words]);
    if (asked.current?.same !== same) asked.current = { id: newId(), same };
    const end = await press(click, { params: { id }, body: { id: asked.current.id, result, ...words } });
    if (end.at === 'refused' && isBehind(end.error)) onBehind();
  };
  return (
    <OpenDialog
      title={text}
      says={
        <>
          {ai === undefined ? t('aiNone') : t.rich('aiResult', { ...bold, result: t(`whole.${ai}`) })}{' '}
          {now?.source === 'trainer' && t.rich('nowResult', { ...bold, result: t(`whole.${now.result}`) })}{' '}
          {shownIn.length > 0 && `${t('turns', { count: shownIn.length, list: format.list(shownIn.map(String)) })}.`}
        </>
      }
      onClose={onClose}
      acts={
        <>
          <Button
            control={control('override.save', id)}
            label={result ? t('changeTo', { result: t(`whole.${result}`) }) : t('changeIt')}
            disabledWhy={result ? undefined : t('chooseResult')}
            onClick={(event) => void send(event.nativeEvent)}
          />
          <Button
            control={control('override.keep')}
            kind="text"
            label={t(now?.source === 'ai' || now?.source === 'rule' ? 'keepAi' : 'keepIt')}
            onClick={onClose}
          />
        </>
      }
    >
      <div className="grid gap-4" data-private="">
        <PickOne
          control={control('override.result')}
          label={t('yours')}
          options={RESULTS.map((value) => ({ value, label: t(`whole.${value}`) }))}
          value={result ?? ''}
          onChange={(value) => setResult(value as Result)}
        />
        <TextField
          control={control('override.why')}
          label={t('why')}
          rows={3}
          help={t('whyHelp', { name })}
          value={reason}
          wrong={tried && words.reason === '' ? general('VALIDATION_FAILED') : undefined}
          onChange={(next) => setReason(next.slice(0, LIMITS.note))}
        />
        <TextField
          control={control('override.turns')}
          label={t('whyTurns')}
          help={t('whyTurnsHelp')}
          value={typed}
          wrong={tried && isStrange ? t('problem.no_such_turn') : undefined}
          onChange={setTyped}
        />
        <StandingWords standing={standing} refused={refusedWords(error)} />
      </div>
    </OpenDialog>
  );
}
