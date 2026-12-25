'use client';
import type { Person } from '@caresim/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { PEOPLE } from '../api/centre.ts';
import { useSend, willPass } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';

const NewCodeDialog = lazy(() => import('./new-code-dialog.tsx'));

/**
 * A new sign-in code for somebody. It is held here only, until the box is closed: never in the address, in storage or in
 * what the Copilot sees.
 */
export function useNewCode(returnTo: (person: Person) => HTMLElement | null) {
  const t = useTranslations('newCode');
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const [made, setMade] = useState<{ person: Person; code: string }>();
  const { run, error } = useAction(async (person: Person) => {
    const { code } = await send('people.resetSecret', { params: { id: person.id } });
    setMade({ person, code });
    void data.invalidateQueries({ queryKey: PEOPLE });
  });
  const box = made && (
    <Suspense>
      <NewCodeDialog {...made} returnTo={() => returnTo(made.person)} onClose={() => setMade(undefined)} />
    </Suspense>
  );
  // The answer may have been lost after the old PIN had ended.
  const wrong = error === undefined ? undefined : willPass(error) ? t('lost') : problem(error);
  return { make: (person: Person) => void run(person), wrong, box };
}
