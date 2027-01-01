'use client';
import type { Scenario, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import {
  Button,
  CheckIcon,
  ClockIcon,
  type Column,
  EllipsisIcon,
  Empty,
  Menu,
  type MenuItem,
  PauseIcon,
  PencilIcon,
  Search,
  Table,
  Tabs,
  Tag,
  TriangleAlertIcon,
  XIcon,
} from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useDeferredValue, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { COURSES } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { Gate } from '../shell/gate.tsx';
import { course, goals, scenarios, type View } from './data.ts';
import { type Act, actsOn, canBegin, mayWrite, nextOf, openOf, shownOf } from './life.ts';
import { useNewVersion } from './new-version.ts';

const ActDialog = lazy(() => import('./act-dialog.tsx'));
const NewDialog = lazy(() => import('./new-dialog.tsx'));

const VIEWS: readonly View[] = ['all', 'draft', 'in_review', 'published'];
/** Somebody types faster than this, so a search does not start at every letter. */
const PAUSE = 250;
/** Each goal is a question of its own. Shorter words are in nearly every goal, and more goals say little. */
const [SHORTEST, MOST_GOALS] = [3, 8];

/** What is approved has nothing left to write, only to publish. */
export const pageOf = (one: Scenario) => {
  const n = shownOf(one);
  const isApproved = one.versions.some((some) => some.n === n && some.status === 'approved');
  return `/scenarios/${one.id}/versions/${n}${isApproved ? '' : '/people'}`;
};
const moreOf = (id: string) => () =>
  document.querySelector<HTMLElement>(`[data-control="scenarios.more.${CSS.escape(id)}"]`);
const newButton = () => document.querySelector<HTMLElement>('[data-control="scenarios.new"]');

/** The words that somebody typed, once they rest, and the goals that hold them. */
function useAsked(typed: string) {
  const me = useMe();
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), PAUSE);
    return () => clearTimeout(timer);
  }, [typed]);
  const isLong = q.length >= SHORTEST;
  const own = useQuery({ ...goals(me), enabled: isLong });
  const courses = useQuery({ ...COURSES, enabled: isLong });
  const official = useQuery({ ...course(courses.data?.[0]?.id ?? ''), enabled: isLong && Boolean(courses.data?.[0]) });
  if (!isLong) return { q, about: [] };
  const words = q.toLowerCase();
  const criteria = official.data?.units.flatMap((unit) => unit.criteria) ?? [];
  const all = [
    ...(own.data ?? []).map(({ id, text }) => ({ id, texts: Object.values(text) })),
    ...criteria.map(({ id, text }) => ({ id, texts: [text] })),
  ];
  const about = all.filter(({ texts }) => texts.some((text) => text.toLowerCase().includes(words)));
  return { q, about: about.slice(0, MOST_GOALS).map(({ id }) => id) };
}

type Asked = { act: Act; n: number; scenario: Scenario };

/** The screen Scenarios. */
export default function List() {
  const t = useTranslations('studio');
  const me = useMe();
  const [view, setView] = useState<View>('all');
  const [typed, setTyped] = useState('');
  const [isNew, setNew] = useState(false);
  const [asked, setAsked] = useState<Asked>();
  const [said, setSaid] = useState('');
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="title wrap-anywhere">{t('title')}</h1>
        {mayWrite(me) && <Button control={control('scenarios.new')} label={t('new')} onClick={() => setNew(true)} />}
      </div>
      <Tabs
        label={t('views')}
        tabs={VIEWS.map((id) => ({ id, control: control('scenarios.view', id), label: t(id) }))}
        value={view}
        onChange={(id) => setView(VIEWS.find((one) => one === id) ?? 'all')}
        beside={
          <Search
            control={control('scenarios.search')}
            label={t('search')}
            placeholder={t('searchIn')}
            value={typed}
            onChange={setTyped}
          />
        }
      >
        <div role="status" className="empty:hidden">
          {said && <p className="mb-3">{said}</p>}
        </div>
        <Rows view={view} typed={typed} onAsk={setAsked} />
      </Tabs>
      <p className="small soft flex items-center gap-2">
        <TriangleAlertIcon />
        {t('safetyNote')}
      </p>
      <Suspense>
        {isNew && <NewDialog returnTo={newButton} onClose={() => setNew(false)} />}
        {asked && (
          <ActDialog
            {...asked}
            returnTo={() => moreOf(asked.scenario.id)() ?? newButton()}
            onClose={() => setAsked(undefined)}
            onDone={(words) => {
              setSaid(words);
              setAsked(undefined);
            }}
          />
        )}
      </Suspense>
    </>
  );
}

const ASKS = {
  pause: { control: 'scenarios.askPause', words: 'pause' },
  restore: { control: 'scenarios.askRestore', words: 'startAgain' },
  retire: { control: 'scenarios.askRetire', words: 'retire' },
  discard: { control: 'scenarios.askDiscard', words: 'throwAway' },
} as const;

function Rows({ view, typed, onAsk }: { view: View; typed: string; onAsk: (asked: Asked) => void }) {
  const t = useTranslations('studio');
  const me = useMe();
  const router = useRouter();
  const { q, about } = useAsked(typed);
  const query = useQuery(scenarios(me, view, q, about));
  const newVersion = useNewVersion();
  // The words of an empty list wait for the list they belong to.
  const shownQ = useDeferredValue(q);

  const itemsOf = (one: Scenario): MenuItem[] => [
    ...(canBegin(one, me)
      ? [
          {
            control: control('scenarios.newVersion', one.id),
            label: t('newVersion'),
            onChoose: () => void newVersion.run(one),
          },
        ]
      : []),
    ...actsOn(one, me).map(({ act, n }) => ({
      control: control(ASKS[act].control, one.id),
      label: t(ASKS[act].words),
      onChoose: () => onAsk({ act, n, scenario: one }),
      final: act !== 'restore',
    })),
  ];
  const columns: Column<Scenario>[] = [
    {
      ...{ id: 'title', title: t('scenario'), phone: 'name' },
      cell: ({ title, safetyCritical }) => (
        <span className="flex flex-wrap items-center gap-2 wrap-anywhere">
          {title.en}
          {safetyCritical && (
            <span className="about-safety">
              <TriangleAlertIcon />
              <span className="vh">{t('safety')}</span>
            </span>
          )}
        </span>
      ),
    },
    { id: 'live', title: t('live'), phone: 'visit', cell: (one) => <Live scenario={one} /> },
    {
      ...{ id: 'next', title: t('next'), phone: 'reason' },
      cell: (one) => {
        const next = nextOf(one);
        return next && <StatusTag {...next} />;
      },
    },
    {
      ...{ id: 'by', title: t('by'), phone: 'time' },
      cell: ({ author }) => (author.id === me.active?.id ? t('you') : author.name),
    },
    {
      ...{ id: 'acts', title: t('actions'), quiet: true, phone: 'act' },
      cell: (one) => {
        const [items, title] = [itemsOf(one), one.title.en];
        return (
          <span className="flex items-center justify-end gap-2">
            <Button
              control={control('scenarios.openOne', one.id)}
              kind="text"
              label={t('openOne', { title })}
              shown={t('open')}
              href={pageOf(one)}
            />
            {items.length > 0 && (
              <Menu label={t('more', { title })} items={items}>
                <Button
                  control={control('scenarios.more', one.id)}
                  kind="paper"
                  icon={EllipsisIcon}
                  iconOnly
                  label={t('more', { title })}
                />
              </Menu>
            )}
          </span>
        );
      },
    },
  ];
  return (
    <>
      <div role="alert" className="empty:hidden">
        {newVersion.wrong && <p className="mb-3">{newVersion.wrong}</p>}
      </div>
      <Gate query={query}>
        {(all) =>
          all.length > 0 ? (
            <Table
              label={t('title')}
              columns={columns}
              rows={all}
              rowId={({ id }) => id}
              rowName={({ title }) => title.en}
              control={control('scenarios.row')}
              onOpen={(one) => router.push(pageOf(one))}
            />
          ) : shownQ ? (
            <p>{t('notFound', { words: shownQ })}</p>
          ) : view === 'all' ? (
            <Empty object="book" title={t('none')}>
              {t(mayWrite(me) ? 'noneSays' : 'noneForYou')}
            </Empty>
          ) : (
            <p>{t('noneHere')}</p>
          )
        }
      </Gate>
    </>
  );
}

const ICONS = {
  draft: PencilIcon,
  in_review: ClockIcon,
  approved: CheckIcon,
  published: CheckIcon,
  suspended: PauseIcon,
  retired: XIcon,
} as const;

function StatusTag({ n, status }: { n: number; status: Version['status'] }) {
  const t = useTranslations('studio.status');
  const words = t(status, { n });
  return (
    <Tag icon={ICONS[status]} tone={status === 'in_review' ? 'soft' : 'plain'}>
      {words}
    </Tag>
  );
}

/** The number trainees have. "Paused" is the word on screen for suspended. */
function Live({ scenario }: { scenario: Scenario }) {
  const t = useTranslations('studio');
  const open = openOf(scenario);
  if (open?.status === 'suspended') return <Tag icon={PauseIcon}>{t('paused')}</Tag>;
  if (open)
    return (
      <>
        <span className="wide-only">{open.n}</span>
        <span className="narrow-only">{t('status.published', { n: open.n })}</span>
      </>
    );
  return scenario.versions.every(({ status }) => status === 'retired') ? (
    <Tag icon={XIcon} tone="soft">
      {t('retired')}
    </Tag>
  ) : null;
}
