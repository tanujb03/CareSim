'use client';
import type { ControlRegistry } from '@caresim/copilot';
import type { Hand } from '@caresim/copilot/act';
import { useRouter } from 'next/navigation';
import { type ComponentType, createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { actsWhile, calls, privateWords } from '../api/heard.ts';

const AskForHand = createContext<() => Promise<Hand>>(() => Promise.reject(new Error('Put a HandProvider around it')));
/** Gives the Copilot's hand. Its code is loaded when it is first wanted, so no page is slower because of it (SDD 20). */
export const useHand = () => useContext(AskForHand);

/** One hand for the whole app, so that it goes on when the page changes. */
export function HandProvider({ registry, children }: { registry: ControlRegistry; children: ReactNode }) {
  const router = useRouter();
  const loaded = useRef<Promise<Hand>>(undefined);
  const [shown, setShown] = useState<{ hand: Hand; Bird: ComponentType<{ hand: Hand }> }>();
  const askForHand = useCallback(() => {
    loaded.current ??= import('@caresim/copilot/act').then(({ createCover, createHand, SparrowOnPage }) => {
      const go = (path: string) => router.push(path);
      const hand = createHand({ registry, cover: createCover(privateWords), calls, go });
      privateWords.onNewStart(hand.end);
      // Not while the person has stopped it, and not when it waits for their own press.
      actsWhile(() => hand.doing() === 'working');
      setShown({ hand, Bird: SparrowOnPage });
      return hand;
    });
    // Without a connection it did not come. The next time it is asked for again.
    loaded.current.catch(() => {
      loaded.current = undefined;
    });
    return loaded.current;
  }, [registry, router]);
  return (
    <AskForHand value={askForHand}>
      {children}
      {shown && <shown.Bird hand={shown.hand} />}
    </AskForHand>
  );
}
