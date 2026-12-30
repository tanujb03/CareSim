'use client';
import { useQueryClient } from '@tanstack/react-query';
import { deviceKeys } from '../visit/device-keys.ts';
import { useAction } from './action.ts';
import { CallFailed } from './call.ts';
import { ME, useSend } from './data.ts';

/** Ends this sign-in. If the API cannot be told, the person stays signed in, and the page says so. */
export function useSignOut() {
  const send = useSend();
  const data = useQueryClient();
  return useAction(async () => {
    await send('auth.signOut', {});
    deviceKeys.forgetAll();
    // The same as being signed out from elsewhere: signed-in.tsx empties the memory and leads to the door.
    const error = new CallFailed('UNAUTHENTICATED', '');
    data.getQueryCache().find({ queryKey: ME.queryKey })?.setState({ data: undefined, error, status: 'error' });
  });
}
