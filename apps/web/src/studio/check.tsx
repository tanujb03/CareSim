'use client';
import { control } from '@caresim/copilot/studio';
import { quickFindings } from '@caresim/engine';
import { Finding } from '@caresim/ui';
import { useMemo, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { useLanguageName } from '../centre/languages.ts';
import { useAims } from './aims.ts';
import { approvedIn, type Explained, explain, gapsIn, type Named, worthShowing } from './findings.ts';
import { useNameOf, useStudio } from './frame.tsx';
import { Happens } from './happens.tsx';
import { useEventName, useLineName } from './names.ts';
import { replay } from './watch.ts';

const OPENS = { people: 'fix', goals: 'openGoals', words: 'openWords' } as const;
type Item = Explained & {
  id: string;
  code?: string;
  isWarning: boolean;
  /** The shortest way to make it happen, if there is one that can be shown. */
  path?: readonly string[] | undefined;
};

function useNamed(): Named {
  const format = useFormatter();
  const t = useTranslations('studio.person');
  const [event, line, language, nameOf] = [useEventName(), useLineName(), useLanguageName(), useNameOf()];
  return {
    event,
    line,
    language,
    persona: (id) => t('persona', { name: nameOf(id) }),
    list: (all) => format.list(all),
  };
}

/** The screen StudioCheck: what is wrong, how it happens, and the way to the place that mends it. */
export default function Check() {
  const t = useTranslations('studio');
  const { version, content, checking, seesSecrets } = useStudio();
  const { report, isFailed } = checking;
  const named = useNamed();
  const { of } = useAims();
  const [chosen, setChosen] = useState<string>();
  const beside = useRef<HTMLHeadingElement>(null);
  const seen = useMemo(
    () => report?.findings ?? quickFindings(content, approvedIn(version.languages).split(' ').filter(Boolean)),
    [report, content, version.languages],
  );
  if (!seesSecrets) return <p>{t('checking.notForYou')}</p>;

  const items: Item[] = [
    ...gapsIn(content).map((gap, at) => ({ ...gap, id: `gap.${at + 1}`, isWarning: false })),
    ...worthShowing(content, seen, ['draft', 'in_review'].includes(version.status)).map((one, at) => ({
      ...explain(content, one, named),
      ...{ id: `${one.code}.${at + 1}`, code: one.code, isWarning: one.level === 'warning', path: one.path },
    })),
  ];
  const [wrong, doubts] = [items.filter((one) => !one.isWarning), items.filter((one) => one.isWarning)];
  const shown = items.filter(({ path }) => path && replay(content, path));
  const watched = shown.find(({ id }) => id === chosen) ?? shown[0];
  const watch = (id: string) => {
    setChosen(id);
    requestAnimationFrame(() => beside.current?.focus());
  };
  const list = (some: Item[]) =>
    some.map(({ id, code, says, values, fix, path, isWarning }) => (
      <Finding
        key={id}
        control={control('studio.finding', id)}
        title={t(`found.${says}.title`, says === 'noProof' ? { name: of(`${values.name}`)?.text ?? '' } : values)}
        warning={isWarning}
        {...(code ? { code } : {})}
        {...(path ? { steps: path.map(named.event) } : {})}
        {...(fix
          ? {
              action: {
                control: control('studio.finding.fix', id),
                kind: 'text',
                label: t(`checking.${OPENS[fix.page]}`),
                href: `/scenarios/${version.scenarioId}/versions/${version.n}/${fix.page}${fix.at && `?at=${encodeURIComponent(fix.at)}`}`,
              },
            }
          : {})}
        {...(path && watched?.id !== id && shown.some((one) => one.id === id)
          ? {
              more: {
                control: control('studio.finding.watch', id),
                label: t('checking.watch'),
                onClick: () => watch(id),
              },
            }
          : {})}
      >
        {t(`found.${says}.text`, values)}
      </Finding>
    ));

  return (
    // A finding names the secret that it is about, so the Copilot reads none of this (INV-01).
    <div className="cols-side" data-private>
      <div className="grid gap-4">
        <div role="status" className="empty:absolute">
          {!report && !isFailed && (
            <p className="small soft">
              {t('checking.walking')} {t('checking.quick')}
            </p>
          )}
          {report && wrong.length === 0 && <h2 className="heading">{t('checking.fine', { count: report.size })}</h2>}
        </div>
        <div role="alert" className="empty:hidden">
          {isFailed && <p>{t('checking.failed')}</p>}
        </div>
        {wrong.length > 0 && (
          <section>
            <h2 className="heading">{t('checking.stops', { count: wrong.length })}</h2>
            {list(wrong)}
          </section>
        )}
        {doubts.length > 0 && (
          <section>
            <h2 className="heading">{t('checking.think', { count: doubts.length })}</h2>
            {list(doubts)}
          </section>
        )}
        {report &&
          wrong.length > 0 &&
          report.size > 0 &&
          !report.findings.some(({ code }) => code === 'TOO_COMPLEX') && (
            <p className="small soft">{t('checking.walked', { count: report.size, ms: report.ms })}</p>
          )}
      </div>
      <aside>{watched?.path && <Happens key={watched.id} path={watched.path} heading={beside} />}</aside>
    </div>
  );
}
