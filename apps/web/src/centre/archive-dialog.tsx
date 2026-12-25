'use client';
import type { Batch } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, OpenDialog } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { BATCHES, PEOPLE } from '../api/centre.ts';
import { useCritical } from '../api/critical.ts';
import { codeOf } from '../api/data.ts';
import { StandingWords } from './standing.tsx';

type ArchiveDialogProps = { batch: Batch; onClose: () => void; onDone: (words: string) => void };

/** "Archive" (screen BatchEdit). Nothing brings a batch back, so it needs a person's own press (INV-10). */
export default function ArchiveDialog({ batch, onClose, onDone }: ArchiveDialogProps) {
  const t = useTranslations('batches');
  const data = useQueryClient();
  const { id, name } = batch;
  const again = () => {
    void data.invalidateQueries({ queryKey: BATCHES });
    void data.invalidateQueries({ queryKey: PEOPLE });
  };
  const { press, standing, busy } = useCritical('batches.archive', {
    done: () => {
      again();
      onDone(t('archived', { name }));
    },
    look: async () => (await call('batches.get', { params: { id } })).status === 'archived',
  });
  const close = () => {
    // Nobody waits for the answer any more, so the list has to tell.
    if (busy) again();
    onClose();
  };
  const error = standing.at === 'refused' ? standing.error : undefined;
  const refused = codeOf(error) === 'HAS_OPEN_WORK' ? t('closeFirst', { count: openIn(error) }) : undefined;
  return (
    <OpenDialog
      title={t('archiveTitle', { name })}
      says={t('archiveSays')}
      returnTo={() => document.querySelector<HTMLElement>('[data-control="batches.openArchive"]')}
      onClose={close}
      acts={
        <>
          <Button
            control={control('batches.archive', id)}
            kind="final"
            label={t('archiveOne', { name })}
            onClick={(event) => void press(event.nativeEvent, { params: { id } })}
          />
          <Button control={control('batches.keep')} kind="paper" label={t('keep', { name })} onClick={close} />
        </>
      }
    >
      <StandingWords standing={standing} refused={refused} />
    </OpenDialog>
  );
}

/** How many assignments are still open, as the API says. */
function openIn(error: unknown): number {
  const details: unknown = Reflect.get(Object(error), 'details');
  const assignments: unknown = Reflect.get(Object(details), 'assignments');
  return Array.isArray(assignments) ? assignments.length : 0;
}
