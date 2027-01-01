'use client';
import type { RequestOf } from '@caresim/contracts';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { useAction } from '../api/action.ts';
import { CallFailed } from '../api/call.ts';
import { codeOf, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { deviceKeys } from './device-keys.ts';

export type Asked = NonNullable<RequestOf<'attempts.start'>['body']>;

/**
 * Starts the visit and goes in. If one is open already, it leads there: the page of the visit says where it is.
 * "back": the page to which a visit that only tries a version leads back.
 */
export function useStart(back?: string) {
  const send = useSend();
  const router = useRouter();
  // The same request again gets the same visit (API 1), but only with the same choices.
  const asked = useRef<{ id: string; same: string }>(undefined);
  return useAction(async (body: Omit<Asked, 'id'>) => {
    const same = JSON.stringify(body);
    if (asked.current?.same !== same) asked.current = { id: newId(), same };
    const { id } = asked.current;
    try {
      const started = await send('attempts.start', { body: { ...body, id } });
      deviceKeys.keep(started.id, started);
      if (back !== undefined) deviceKeys.keepWayBack(started.id, back);
      router.push(`/visit/${started.id}`);
    } catch (error) {
      const open = codeOf(error) === 'ATTEMPT_OPEN' && error instanceof CallFailed && error.details?.attemptId;
      if (typeof open !== 'string') throw error;
      router.push(`/visit/${open}`);
    }
  });
}
