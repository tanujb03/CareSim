'use client';
import type { Scenario } from '@caresim/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAction } from '../api/action.ts';
import { useSend } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { SCENARIOS } from './data.ts';
import { newestOf } from './life.ts';

/** Makes a draft with the contents of an older version, and opens it. Without a number: of the newest one. */
export function useNewVersion() {
  const [send, data, router, problem] = [useSend(), useQueryClient(), useRouter(), useProblem()];
  const { run, error, busy } = useAction(async (one: Scenario, from: number = newestOf(one)) => {
    const { n } = await send('versions.create', { params: { id: one.id }, body: { from } });
    void data.invalidateQueries({ queryKey: SCENARIOS });
    router.push(`/scenarios/${one.id}/versions/${n}/people`);
  });
  return { run, busy, wrong: error === undefined ? undefined : problem(error) };
}
