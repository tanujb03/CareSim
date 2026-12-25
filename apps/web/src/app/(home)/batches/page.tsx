'use client';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { batches } from '../../../api/centre.ts';
import { useMe } from '../../../api/data.ts';
import { Gate } from '../../../shell/gate.tsx';

/** "Batches" in a trainer's band leads straight to a batch: the newest of theirs. */
export default function Page() {
  const query = useQuery(batches(useMe()));
  return <Gate query={query}>{([first]) => (first ? <Onward id={first.id} /> : <None />)}</Gate>;
}

function Onward({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => router.replace(`/batches/${id}`), [router, id]);
  return null;
}
function None() {
  const t = useTranslations('batches');
  return (
    <>
      <h1 className="title mb-4">{t('title')}</h1>
      <p>{t('noneOfYours')}</p>
    </>
  );
}
