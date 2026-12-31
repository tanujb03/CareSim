'use client';
import { usePathname } from 'next/navigation';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

type Said = { readonly words: string; readonly path: string };
const Say = createContext<(words: string, path: string) => void>(() => undefined);
/** Says on the page that opens next what was done on this one. */
export const useSay = () => useContext(Say);

/** Stands above every page of the review. It is said once, on the page it was meant for. */
export function SaidHere({ children }: { children: ReactNode }) {
  const [said, setSaid] = useState<Said>();
  const path = usePathname();
  const line = useRef<HTMLParagraphElement>(null);
  const words = said?.path === path ? said.words : undefined;
  useEffect(() => {
    if (words !== undefined) line.current?.focus();
  }, [words]);
  return (
    <Say value={useCallback((what, where) => setSaid({ words: what, path: where }), [])}>
      <div role="status" className="empty:hidden">
        {words !== undefined && (
          <p ref={line} tabIndex={-1}>
            {words}
          </p>
        )}
      </div>
      {children}
    </Say>
  );
}
