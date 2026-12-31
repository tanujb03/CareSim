'use client';
import type { Me, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
  const { report } = useStudio().checking;
  const { run, busy, error } = useAction(async () => {
    // Without this the reviewer would get what was there before the last words. The page says why it is not saved.
    if (!(await saver.settle())) return;
    try {
      const sent = await send('versions.submit', { params: { id, n }, body: {} });
      data.setQueryData(versionKey(me, id, n), sent);
      void data.invalidateQueries({ queryKey: SCENARIOS });
      setSaid(t(sent.status === 'in_review' ? 'sent' : 'published'));
    } catch (wrong) {
      if (['CHECKER_FAILED', 'VALIDATION_FAILED'].includes(codeOf(wrong) ?? ''))
        router.push(`/scenarios/${id}/versions/${n}/check`);
      throw wrong;
    }
  });
  return (
    <div className="grid justify-items-end gap-2">
      {mayPress && (
        <Button
          control={control('studio.send')}
          kind={report?.ok ? 'clay' : 'paper'}
          label={t(busy ? 'sending' : 'send')}
          onClick={() => void run()}
        />
      )}
      <p role="alert" className="small empty:hidden">
        {error !== undefined && problem(error)}
      </p>
      <p role="status" className="small empty:hidden">
        {said}
      </p>
    </div>
  );
}
