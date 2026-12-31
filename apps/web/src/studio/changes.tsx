'use client';
import type { Scenario, Version } from '@caresim/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { changes } from './data.ts';
import { olderThan } from './life.ts';

/** What changed since the version before, a sentence each. It can name a secret, so the Copilot reads none of it (INV-01). */
export function Changes({ version, scenario }: { version: Version; scenario: Scenario }) {
  const t = useTranslations('studio.judging');
  const problem = useProblem();
  const since = olderThan(scenario, version.n);
  const { data, error } = useQuery({ ...changes(useMe(), version, since), enabled: since !== undefined });
  if (since === undefined) return <p>{t('first')}</p>;
  return (
    <section data-private>
      <h2 className="heading">{t('changed', { n: since })}</h2>
      {data ? (
        data.length > 0 ? (
          <ul className="list">
            {data.map((one, at) => (
              // Two sentences may be the same words, about two lines of the same name.
              <li key={at} className="wrap-anywhere">
                {one}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('nothing', { n: since })}</p>
        )
      ) : (
        <p role={error ? 'alert' : 'status'}>{error ? problem(error) : t('changedIn')}</p>
      )}
    </section>
  );
}
