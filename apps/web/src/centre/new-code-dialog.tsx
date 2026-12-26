'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, OpenDialog } from '@caresim/ui';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { firstName, spaced } from './person.ts';

type NewCodeDialogProps = { person: Person; code: string; returnTo: () => HTMLElement | null; onClose: () => void };

/** The screen NewCode. */
export default function NewCodeDialog({ person, code, returnTo, onClose }: NewCodeDialogProps) {
  const t = useTranslations('newCode');
  const [copied, setCopied] = useState(false);
  const name = firstName(person.name);
  const kind =
    person.status === 'invited' ? 'invited' : person.roles.every((role) => role === 'trainee') ? 'trainee' : 'staff';
  const copy = () =>
    navigator.clipboard.writeText(code).then(
      () => setCopied(true),
      // The browser said no. The code is there to be read.
      () => setCopied(false),
    );
  return (
    <OpenDialog
      once
      title={t('title', { name })}
      says={t(kind, { name })}
      returnTo={returnTo}
      onClose={onClose}
      acts={
        <>
          <Button
            control={control('newCode.copy')}
            kind="paper"
            label={t(copied ? 'copied' : 'copy')}
            onClick={() => void copy()}
          />
          <Button control={control('newCode.given')} label={t('given')} onClick={onClose} />
        </>
      }
    >
      <p className="code" data-private="">
        {spaced(code)}
      </p>
    </OpenDialog>
  );
}
