import type { ReactNode } from 'react';

/** The dado at the foot of a page with one thing to do. What went wrong stands right above its button. */
export function FootBar({ problem, children }: { problem?: string | undefined; children: ReactNode }) {
  return (
    <div className="dado foot-bar sticky bottom-0 grid gap-2 px-4 pt-4 pb-6">
      <div role="alert">{problem && <p className="body">{problem}</p>}</div>
      <div className="max-w-[var(--width-text)]">{children}</div>
    </div>
  );
}
