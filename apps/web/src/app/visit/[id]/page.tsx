'use client';
import { useParams } from 'next/navigation';
import { Said } from '../../../visit/said.tsx';
import { VisitFrame } from '../../../visit/visit-frame.tsx';

/** The screen Elsewhere, and what was said while the visit is here. S3-06 builds Practice in place of that. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <VisitFrame id={id}>{(attempt) => <Said attempt={attempt} />}</VisitFrame>;
}
