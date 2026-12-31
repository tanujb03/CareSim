'use client';
import { Practice } from './practice.tsx';
import { VisitFrame } from './visit-frame.tsx';

/** Everything of a visit in one piece, so that nothing has to be loaded any more when it moves away. */
export default function OpenVisit({ id }: { id: string }) {
  return <VisitFrame id={id}>{(now, visit) => <Practice now={now} visit={visit} />}</VisitFrame>;
}
