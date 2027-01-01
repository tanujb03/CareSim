'use client';
import { dayInIndia, type Me, type Scenario, type Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, DemoLabel } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { useCritical } from '../api/critical.ts';
import { useMe } from '../api/data.ts';
import { StandingWords } from '../centre/standing.tsx';
import { useDate } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { Changes } from './changes.tsx';
import { SCENARIOS, scenario, version, versionKey } from './data.ts';
import { worthShowing } from './findings.ts';
import { mayWrite, seesSecrets } from './life.ts';

type Shown = { me: Me; version: Version; scenario: Scenario };

/** The screen CopilotStops, without the Copilot: one version, who approved it, and publishing it for good. */
export default function OneVersion({ id, n }: { id: string; n: number }) {
  const me = useMe();
  const about = useQuery(scenario(me, id));
  const query = useQuery(version(me, id, n));
  return (
    <Gate query={query}>
      {(one) => <Gate query={about}>{(all) => <Open key={one.id} me={me} version={one} scenario={all} />}</Gate>}
    </Gate>
  );
}

function Open({ me, version: one, scenario: all }: Shown) {
  const t = useTranslations('studio');
  const { n, status, scenarioId, content } = one;
  const page = `/scenarios/${scenarioId}/versions/${n}`;
  // Found when it was sent, before anybody had approved a language: that nobody had is no news here.
  const found = seesSecrets(me) ? worthShowing(content, one.findings, true) : [];
  const doubts = found.filter(({ level }) => level === 'warning').length;
  const isApproved = status === 'approved';
  // Whoever has just published by keyboard goes on from the words that say so.
  const [isDone, setDone] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isDone) said.current?.focus();
  }, [isDone]);
  return (
    <>
      <p className="crumb">
        <Button control={control('studio.back')} kind="text" label={t('title')} href="/scenarios" />
      </p>
      <div>
        <h1 className="title wrap-anywhere">
          {t('judging.named', { title: content.text.en?.title ?? all.title.en, n })}
        </h1>
        <DemoLabel />
      </div>
      {isApproved || status === 'published' ? (
        <p>
          <ApprovedBy version={one} /> {one.findingsAre === 'full' && t('publishing.fine')}
        </p>
      ) : (
        <p>{t('publishing.is', { n, status: t(status === 'draft' ? 'aDraft' : `statusOf.${status}`) })}</p>
      )}
      <Changes version={one} scenario={all} />
      <p className="flex flex-wrap gap-4">
        <Button control={control('publish.readAll')} kind="text" label={t('judging.readAll')} href={`${page}/people`} />
        {doubts > 0 && (
          <Button
            control={control('publish.doubts')}
            kind="text"
            label={t('judging.doubts', { count: doubts })}
            href={`${page}/check`}
          />
        )}
      </p>
      {isApproved &&
        (mayWrite(me) ? (
          <Publish me={me} version={one} onDone={() => setDone(true)} />
        ) : (
          <p>{t('publishing.byTrainer')}</p>
        ))}
      <div role="status" className="empty:hidden">
        {status === 'published' && (
          <p ref={said} tabIndex={-1}>
            {mayWrite(me) ? t('publishing.done', { n }) : t('lockedLive', { n })}
          </p>
        )}
      </div>
      {status === 'published' && mayWrite(me) && (
        <p>
          <Button control={control('publish.set')} label={t('publishing.set')} href="/assignments/new" />
        </p>
      )}
    </>
  );
}

/** Whose name stands under it. An ordinary scenario may do without a reviewer, if the centre allows that. */
function ApprovedBy({ version: { decisions } }: { version: Version }) {
  const t = useTranslations('studio.publishing');
  const date = useDate();
  const last = decisions.findLast(({ decision }) => decision === 'approve');
  if (!last) return t('noReviewer');
  const { at, by } = last;
  return dayInIndia(new Date(at)) === dayInIndia(new Date())
    ? t('approvedToday', { name: by.name })
    : t('approvedOn', { name: by.name, day: date(at) });
}

/** Said before the press, because afterwards nothing can be mended (INV-04). */
function Publish({ me, version: one, onDone }: { me: Me; version: Version; onDone: () => void }) {
  const t = useTranslations('studio.publishing');
  const data = useQueryClient();
  const { scenarioId: id, n } = one;
  const params = { id, n };
  const { press, standing, busy } = useCritical('versions.publish', {
    done: (published) => {
      if (published) data.setQueryData(versionKey(me, id, n), published);
      onDone();
      void data.invalidateQueries({ queryKey: SCENARIOS });
    },
    look: async () => (await call('versions.get', { params })).status === 'published',
  });
  return (
    <section className="grid gap-3">
      <p className="max-w-[var(--width-text)]">{t('forever')}</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button
          control={control('publish.do', `${id}.${n}`)}
          label={t('do', { n })}
          onClick={({ nativeEvent }) => busy || void press(nativeEvent, { params })}
        />
        <Button control={control('publish.later')} kind="text" label={t('later')} href="/scenarios" />
      </div>
      <StandingWords standing={standing} />
    </section>
  );
}
