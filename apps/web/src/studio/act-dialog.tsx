'use client';
import type { Scenario } from '@caresim/contracts';
import { control, type StudioControlName } from '@caresim/copilot/studio';
import { Button, OpenDialog, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { type Standing, useCritical } from '../api/critical.ts';
import { codeOf } from '../api/data.ts';
import { StandingWords } from '../centre/standing.tsx';
import { SCENARIOS } from './data.ts';
import { type Act, openOf } from './life.ts';

const ACTS = {
  pause: { route: 'versions.suspend', control: 'scenarios.pause', words: 'pausing', becomes: 'suspended' },
  restore: { route: 'versions.restore', control: 'scenarios.restore', words: 'restoring', becomes: 'published' },
  retire: { route: 'versions.retire', control: 'scenarios.retire', words: 'retiring', becomes: 'retired' },
  discard: { route: 'versions.discard', control: 'scenarios.discard', words: 'discarding', becomes: undefined },
} as const satisfies Record<Act, { control: StudioControlName; [other: string]: unknown }>;

type ActDialogProps = {
  scenario: Scenario;
  act: Act;
  n: number;
  /** Where the focus goes when it closes. */
  returnTo: () => HTMLElement | null;
  onClose: () => void;
  onDone: (words: string) => void;
};

/**
 * Pausing, starting again, retiring, and throwing away a draft (screens Scenarios and PauseScenario). Each needs a
 * person's own press (INV-10).
 */
export default function ActDialog({ scenario, act, n, returnTo, onClose, onDone }: ActDialogProps) {
  const t = useTranslations('studio');
  const data = useQueryClient();
  const [reason, setReason] = useState('');
  const [isMissing, setMissing] = useState(false);
  const { route, control: name, words, becomes } = ACTS[act];
  const { id, title } = scenario;
  const params = { id, n };
  const again = () => void data.invalidateQueries({ queryKey: SCENARIOS });
  const { press, standing, busy } = useCritical<typeof route>(route, {
    done: () => {
      again();
      onDone(t(`${words}.done`, { title: title.en, n }));
    },
    look: async () => {
      const now = await call('scenarios.get', { params: { id } }).catch((error: unknown) => {
        // With its only draft the scenario goes too.
        if (codeOf(error) === 'NOT_FOUND') return undefined;
        throw error;
      });
      return now?.versions.find((one) => one.n === n)?.status === becomes;
    },
  });
  const close = () => {
    // Nobody waits for the answer any more, so the list has to tell.
    if (busy) again();
    onClose();
  };
  const asksWhy = act === 'pause' || act === 'restore';
  const go = (event: Event) => {
    const given = reason.trim();
    setMissing(asksWhy && !given);
    if (asksWhy && !given) return;
    // The routes that ask why take a body, and the other two take none. The type of four routes at once cannot say that.
    void press(event, (asksWhy ? { params, body: { reason: given } } : { params }) as Parameters<typeof press>[1]);
  };
  const says = act === 'discard' && !openOf(scenario) ? t('discarding.saysOnly') : t(`${words}.says`);
  return (
    <OpenDialog
      title={t(`${words}.title`, { title: title.en, n })}
      says={says}
      returnTo={returnTo}
      onClose={close}
      acts={
        <>
          <Button
            control={control(name, `${id}.${n}`)}
            kind={act === 'restore' ? 'clay' : 'final'}
            label={t(`${words}.do`)}
            onClick={(event) => go(event.nativeEvent)}
          />
          <Button control={control('scenarios.keep')} kind="text" label={t(`${words}.keep`)} onClick={close} />
        </>
      }
    >
      {asksWhy && (
        <TextField
          control={control('scenarios.why')}
          label={t(act === 'pause' ? 'pausing.why' : 'restoring.why')}
          help={act === 'pause' ? t('pausing.whyNote') : undefined}
          rows={2}
          value={reason}
          wrong={isMissing ? t('whyNeeded') : undefined}
          onChange={(next) => {
            setReason(next);
            setMissing(false);
          }}
        />
      )}
      <StandingWords standing={standing} refused={refusedIn(standing) ? t('retiring.closeFirst') : undefined} />
    </OpenDialog>
  );
}

const refusedIn = (standing: Standing) => standing.at === 'refused' && codeOf(standing.error) === 'HAS_OPEN_WORK';
