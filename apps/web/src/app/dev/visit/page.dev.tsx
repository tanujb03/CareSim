import { Suspense } from 'react';
import { VisitTrial } from './trial.tsx';

/**
 * /dev/visit: a visit in plain words, before S3-06 builds the page for it. For developers only, like every page called
 * page.dev.tsx. Sign in as a trainee first. With ?id= it goes on with that visit.
 */
export default function Page() {
  return (
    <Suspense>
      <VisitTrial />
    </Suspense>
  );
}
