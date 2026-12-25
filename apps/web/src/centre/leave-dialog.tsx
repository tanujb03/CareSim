'use client';
import { control } from '@caresim/copilot';
import { Button, OpenDialog } from '@caresim/ui';
import { useTranslations } from 'use-intl';

/** "Leaving without printing asks once" (screen InviteCodes). */
export default function LeaveDialog({ onAnswer }: { onAnswer: (leave: boolean) => void }) {
  const t = useTranslations('cards');
  return (
    <OpenDialog
      title={t('leaveTitle')}
      says={t('leaveSays')}
      onClose={() => onAnswer(false)}
      acts={
        <>
          <Button control={control('cards.stay')} label={t('stay')} onClick={() => onAnswer(false)} />
          <Button control={control('cards.leave')} kind="paper" label={t('leave')} onClick={() => onAnswer(true)} />
        </>
      }
    />
  );
}
