'use client';
import type { Me, Scenario, ScenarioContent, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, DemoLabel, TabLinks } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { createContext, type ReactNode, use, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { useMe, useSend } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { isReviewer } from '../shell/roles.ts';
import { type Checking, useCheck } from './checking.ts';
import { Clashes } from './clashes.tsx';
import { scenario, version, versionKey } from './data.ts';
import type { Edit } from './edits.ts';
import { approvedIn } from './findings.ts';
import { unsavedMarks, useKept, useLeaving } from './leaving.ts';
import { canBegin, isMine, mayWrite, newestOf, seesSecrets } from './life.ts';
import { useNewVersion } from './new-version.ts';
import { createSaver, type Saver, type Saving } from './saver.ts';
import { SendForReview } from './send.tsx';

type Studio = {
  /** As the API has it. What is written stands in `content`. */
  version: Version;
  content: ScenarioContent;
  /** Changes the draft here at once. It saves by itself a second later. */
  change: (edit: Edit) => void;
  /** Why nothing can be changed. Nothing: it can. */
  lockedWhy: string | undefined;
  /** Secrets are left out for whoever neither writes nor judges. */
  seesSecrets: boolean;
  /** What the checker says about `content`. It walks in the background while somebody writes. */
  checking: Checking;
};
const StudioContext = createContext<Studio | undefined>(undefined);
export function useStudio(): Studio {
  const studio = use(StudioContext);
  if (!studio) throw new Error('This belongs inside the studio');
  return studio;
}

/** The name in English, which is what the people who write here read. */
export function useNameOf(): (id: string | undefined) => string {
  const t = useTranslations('studio.person');
  const { text } = useStudio().content;
  return (id) => (id && text.en?.characters?.[id]?.name) || t('nameless');
}

const PARTS = ['people', 'words', 'goals', 'check'] as const;
/** "Saved just now" is true for this long. */
const JUST_NOW = 60_000;

/** What every part of the studio stands in: the name, the version, whether it is saved, and the way to the others. */
export default function Frame({ id, n, children }: { id: string; n: number; children: ReactNode }) {
  const me = useMe();
  const about = useQuery(scenario(me, id));
  const query = useQuery(version(me, id, n));
  return (
    <Gate query={query}>
      {(one) => (
        <Gate query={about}>
          {(all) => (
            <Open key={`${me.active?.id} ${one.id}`} me={me} version={one} scenario={all}>
              {children}
            </Open>
          )}
        </Gate>
      )}
    </Gate>
  );
}

function useSaver(me: Me, one: Version): Saver {
  const [send, data] = [useSend(), useQueryClient()];
  const params = { id: one.scenarioId, n: one.n };
  const saver = useKept(me, one, () =>
    createSaver(one, {
      send: (rev, content) => send('versions.save', { params, body: { rev, content } }),
      load: () => call('versions.get', { params }),
      onSaved: (saved) => data.setQueryData(versionKey(me, params.id, params.n), saved),
    }),
  );
  useEffect(() => {
    const save = () => void saver.settle();
    const hide = () => document.visibilityState === 'hidden' && save();
    const leave = (event: BeforeUnloadEvent) => {
      if (saver.now().at === 'saved') return;
      save();
      event.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', leave);
    };
  }, [saver]);
  useLeaving(saver, `/scenarios/${params.id}/versions/${params.n}/`);
  return saver;
}

type OpenProps = { me: Me; version: Version; scenario: Scenario; children: ReactNode };

function Open({ me, version: one, scenario: all, children }: OpenProps) {
  const t = useTranslations('studio');
  const pathname = usePathname();
  const saver = useSaver(me, one);
  const saving = useSyncExternalStore(saver.listen, saver.now, saver.now);
  const { n, status } = one;
  const isDraft = status === 'draft';
  const statusWord = t(`statusOf.${status}`);
  const lockedWhy = !isDraft
    ? status === 'published'
      ? t('lockedLive', { n })
      : t('locked', { n, status: statusWord })
    : mayWrite(me)
      ? undefined
      : t('lockedForYou');
  // A version that cannot be changed here is shown as the API has it now.
  const content = lockedWhy ? one.content : saving.content;
  const sees = seesSecrets(me);
  // Without the secrets it would find faults that are not there.
  const checking = useCheck(content, approvedIn(one.languages), sees);
  const studio = useMemo(
    () => ({ version: one, content, change: saver.change, lockedWhy, seesSecrets: sees, checking }),
    [one, content, saver, lockedWhy, sees, checking],
  );
  return (
    <StudioContext value={studio}>
      <p className="crumb">
        <Button control={control('studio.back')} kind="text" label={t('title')} href="/scenarios" />
      </p>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="title wrap-anywhere">{content.text.en?.title ?? all.title.en}</h1>
          <p className="small soft">
            {t('version', { n, status: statusWord })} <SavedWords saving={saving} />
          </p>
          <DemoLabel />
        </div>
        <NextStep me={me} version={one} />
        <SendForReview me={me} version={one} mayPress={!lockedWhy && isMine(all, n)} saver={saver} />
      </div>
      {lockedWhy && <Locked why={lockedWhy} me={me} scenario={all} n={n} />}
      <Reason version={one} />
      {!sees && <p className="small soft">{t('hidden')}</p>}
      <p className="small soft narrow-only">{t('forLaptops')}</p>
      <Failed saving={saving} />
      {saving.clash && <Clashes saving={saving} onChoose={saver.choose} />}
      <TabLinks
        label={t('parts')}
        links={PARTS.filter((part) => sees || part !== 'check').map((part) => {
          const href = `/scenarios/${one.scenarioId}/versions/${n}/${part}`;
          return { control: control('studio.part', part), label: t(part), href, here: pathname === href };
        })}
      />
      {children}
    </StudioContext>
  );
}

/** What is written here goes on elsewhere: to the page where a reviewer decides, or where a trainer publishes. */
function NextStep({ me, version: { scenarioId: id, n, status } }: { me: Me; version: Version }) {
  const t = useTranslations('studio');
  if (status === 'in_review' && isReviewer(me))
    return <Button control={control('studio.toDecide')} label={t('toDecide')} href={`/reviews/${id}/${n}`} />;
  if (status === 'approved' && mayWrite(me))
    return (
      <Button control={control('studio.toPublish')} label={t('toPublish')} href={`/scenarios/${id}/versions/${n}`} />
    );
  return null;
}

/** Why a reviewer sent it back, or why it is paused. Such words can name a secret, so the Copilot reads none of them. */
function Reason({ version: { status, decisions, pausedBecause } }: { version: Version }) {
  const t = useTranslations('studio');
  const last = decisions.at(-1);
  if (status === 'suspended' && pausedBecause)
    return (
      <p className="wrap-anywhere" data-private>
        {t('pausedWhy', { reason: pausedBecause })}
      </p>
    );
  if (status !== 'draft' || last?.decision !== 'return') return null;
  return (
    <p className="card wrap-anywhere" data-private>
      {t('sentBack', { name: last.by.name, reason: last.reason })}
    </p>
  );
}

function SavedWords({ saving: { at, savedAt } }: { saving: Saving }) {
  const t = useTranslations('studio');
  const format = useFormatter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!savedAt) return;
    setNow(Date.now());
    const timer = setTimeout(() => setNow(Date.now()), JUST_NOW);
    return () => clearTimeout(timer);
  }, [savedAt]);
  if (at === 'failed' || at === 'clash') return t('notSaved');
  if (at !== 'saved') return t('saving');
  if (!savedAt) return null;
  if (now - savedAt.getTime() < JUST_NOW) return t('savedNow');
  return t('savedAt', { time: format.dateTime(savedAt, { hour: 'numeric', minute: '2-digit' }) });
}

function Failed({ saving: { at, error } }: { saving: Saving }) {
  const t = useTranslations('studio');
  const problem = useProblem();
  return (
    <div role="alert" className="empty:hidden" {...(at === 'failed' ? unsavedMarks : {})}>
      {at === 'failed' && (
        <p>
          {t('notSaved')} {problem(error)}
        </p>
      )}
    </div>
  );
}

function Locked({ why, me, scenario: all, n }: { why: string; me: Me; scenario: Scenario; n: number }) {
  const t = useTranslations('studio');
  const { run, wrong } = useNewVersion();
  return (
    <div className="card flex flex-wrap items-center gap-3">
      <p className="flex-1">{why}</p>
      {canBegin(all, me) && (
        <Button
          control={control('studio.newVersion')}
          kind="paper"
          label={t('make', { n: newestOf(all) + 1 })}
          onClick={() => void run(all, n)}
        />
      )}
      <div role="alert" className="empty:hidden">
        {wrong && <p>{wrong}</p>}
      </div>
    </div>
  );
}
