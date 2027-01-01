'use client';
import type { Me, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, OpenDialog, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { codeOf, useSend } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { SCENARIOS, versionKey } from './data.ts';
import { useStudio } from './frame.tsx';
import type { Saver } from './saver.ts';

type Props = { me: Me; version: Version; mayPress: boolean; saver: Saver };

/**
 * Sends what is written to a content reviewer. The API walks the scenario once more, and its word counts. If something
 * is wrong, the page "Check" says what.
 */
export function SendForReview({ me, version: { scenarioId: id, n }, mayPress, saver }: Props) {
  const t = useTranslations('studio.checking');
  const problem = useProblem();
  const [send, data, router] = [useSend(), useQueryClient(), useRouter()];
  const [said, setSaid] = useState<string>();
  const told = useRef<HTMLParagraphElement>(null);
  const { report } = useStudio().checking;
  const [isAsking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const { run, busy, error, clear } = useAction(async () => {
    // Without this the reviewer would get what was there before the last words. The page says why it is not saved.
    if (!(await saver.settle())) return setAsking(false);
    const words = note.trim();
    try {
      const sent = await send('versions.submit', { params: { id, n }, body: words ? { note: words } : {} });
      data.setQueryData(versionKey(me, id, n), sent);
      void data.invalidateQueries({ queryKey: SCENARIOS });
      setSaid(t(sent.status === 'in_review' ? 'sent' : 'published'));
      setAsking(false);
      setNote('');
    } catch (wrong) {
      if (['CHECKER_FAILED', 'VALIDATION_FAILED'].includes(codeOf(wrong) ?? '')) {
        setAsking(false);
        router.push(`/scenarios/${id}/versions/${n}/check`);
      }
      throw wrong;
    }
  });
  const wrong = error !== undefined && problem(error);
  return (
    <div className="grid justify-items-end gap-2">
      {mayPress && (
        <Button
          control={control('studio.send')}
          kind={report?.ok ? 'clay' : 'paper'}
          label={t('send')}
          onClick={() => {
            clear();
            setSaid(undefined);
            setAsking(true);
          }}
        />
      )}
      <p role="alert" className="small empty:hidden">
        {!isAsking && wrong}
      </p>
      <p ref={told} role="status" tabIndex={-1} className="small empty:hidden">
        {said}
      </p>
      {isAsking && (
        <OpenDialog
          title={t('sendTitle', { n })}
          says={t('sendSays')}
          // Once it is sent, the button is gone. Then what was said takes its place.
          returnTo={() =>
            told.current?.textContent
              ? told.current
              : document.querySelector<HTMLElement>('[data-control="studio.send"]')
          }
          onClose={() => setAsking(false)}
          acts={
            <>
              <Button
                control={control('studio.sendNow')}
                label={t(busy ? 'sending' : 'sendNow')}
                onClick={() => void run()}
              />
              <Button
                control={control('studio.sendLeave')}
                kind="text"
                label={t('sendLeave')}
                onClick={() => setAsking(false)}
              />
            </>
          }
        >
          <TextField
            control={control('studio.sendNote')}
            label={t('sendNote')}
            help={t('sendNoteHelp')}
            rows={2}
            value={note}
            onChange={setNote}
          />
          <p role="alert" className="small empty:hidden">
            {wrong}
          </p>
        </OpenDialog>
      )}
    </div>
  );
}
