'use client';
import { Broken } from '../shell/trouble.tsx';

/** Something in the page itself broke. */
export default function Page({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="wall min-h-dvh">
      <Broken code={error.digest} onTryAgain={reset} />
    </main>
  );
}
