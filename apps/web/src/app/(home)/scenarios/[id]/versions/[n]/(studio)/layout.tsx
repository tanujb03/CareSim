'use client';
import { useParams } from 'next/navigation';
import { lazy, type ReactNode, Suspense } from 'react';

const Frame = lazy(() => import('../../../../../../../studio/frame.tsx'));

/** Stays while somebody goes from one part of the studio to another, so that nothing on its way is lost. */
export default function Layout({ children }: { children: ReactNode }) {
  const { id, n } = useParams<{ id: string; n: string }>();
  return (
    <Suspense>
      <Frame id={id} n={Number(n)}>
        {children}
      </Frame>
    </Suspense>
  );
}
