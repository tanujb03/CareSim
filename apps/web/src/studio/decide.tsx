'use client';
import type { Me, Scenario, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, Checkbox, DemoLabel, PickOne, TextField, TriangleAlertIcon } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { useCritical } from '../api/critical.ts';
import { again, codeOf, of, useMe, useSend } from '../api/data.ts';
import { inOrder, useLanguageName } from '../centre/languages.ts';
import { StandingWords } from '../centre/standing.tsx';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { useStart } from '../visit/start.ts';
import { Changes } from './changes.tsx';
import { SCENARIOS, scenario, version, versionKey } from './data.ts';
import { missingIn, worthShowing } from './findings.ts';

type Decision = Version['decisions'][number]['decision'];
/** What a reviewer looks for before approving (design 5.1). It is not saved: it is there to be read each time. */
const LOOKS = ['stereotype', 'person', 'joke', 'source'] as const;

const AGAIN = 20_000;

/** The screen ContentReview: what changed, what the checker says, trying it, and the decision. */
export default function Decide({ id, n }: { id: string; n: number }) {
  const me = useMe();
  const about = useQuery(scenario(me, id));
  const query = useQuery(version(me, id, n));
  return (
    <Gate query={query}>
      {(one) => <Gate query={about}>{(all) => <Open key={one.id} me={me} version={one} scenario={all} />}</Gate>}
    </Gate>
  );
}

function Open({ me, version: one, scenario: all }: { me: Me; version: Version; scenario: Scenario }) {
  const t = useTranslations('studio');
  const { n, rev, status, note, wrote, content } = one;
  const name = one.author?.name || t('judging.someone');
  const [did, setDid] = useState<Decision>();
  // It may be sent back, changed and sent again while this page is open. Then what was ticked was about something else.
  const [opened] = useState(rev);
  const isWaiting = status === 'in_review';
  const isChanged = isWaiting && rev !== opened;
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (did) said.current?.focus();
  }, [did]);
  const changed = useRef<HTMLParagraphElement>(null);
  // The button that was pressed has gone with what was ticked. Whoever is busy elsewhere on the page stays there.
  useEffect(() => {
    if (isChanged && document.activeElement === document.body) changed.current?.focus();
  }, [isChanged]);
  return (
    <>
      <p className="crumb">
        <Button control={control('decide.back')} kind="text" label={t('judging.waiting')} href="/reviews" />
      </p>
      <div>
        <h1 className="title wrap-anywhere">
          {t('judging.named', { title: content.text.en?.title ?? all.title.en, n })}
        </h1>
        <DemoLabel />
      </div>
      <p className="wrap-anywhere" data-private>
        {note ? t('judging.byNote', { name, note }) : t('judging.by', { name })}
      </p>
      <div role="alert" className="empty:hidden">
        {isChanged && (
          <p ref={changed} tabIndex={-1} className="card">
            {t('judging.isChanged', { n })}
          </p>
        )}
      </div>
      <div className="cols-side">
        <div className="grid gap-6">
          <Changes version={one} scenario={all} />
          <Checker version={one} />
          <Before version={one} />
          {isWaiting && <TryIt me={me} version={one} />}
        </div>
        <aside className="grid gap-4">
          {isWaiting && <h2 className="heading">{t('judging.yours')}</h2>}
          {isWaiting && wrote && <p>{t('judging.own')}</p>}
          {isWaiting && !wrote && <Yours key={rev} me={me} version={one} name={name} onDone={setDid} />}
          <div role="status" className="empty:hidden">
            {!isWaiting && (
              <p ref={said} tabIndex={-1}>
                {did
                  ? t(did === 'approve' ? 'judging.didApprove' : 'judging.didReturn', { n, name })
                  : t('judging.over', { n, status: t(status === 'draft' ? 'aDraft' : `statusOf.${status}`) })}
              </p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}

/** As under every other field. */
const Wrong = ({ words }: { words: string }) => (
  <span className="wrong" role="alert">
    <TriangleAlertIcon />
    {words}
  </span>
);

/** The API walks it once more, so that nobody decides on what a browser found some time ago. */
function Checker({ version: { scenarioId: id, n, rev, content } }: { version: Version }) {
  const t = useTranslations('studio.judging');
  const checking = useTranslations('studio.checking');
  const problem = useProblem();
  const [me, send] = [useMe(), useSend()];
  const { data, error } = useQuery({
    // Not among the scenarios: whatever changes there, the same version is as sound as it was.
    queryKey: ['checked', ...of(me), id, n, rev],
    queryFn: () => send('versions.check', { params: { id, n } }),
    staleTime: Number.POSITIVE_INFINITY,
    // The checker runs only a few times a minute for one person. The page asks again by itself.
    refetchInterval: ({ state }) => (codeOf(state.error) === 'RATE_LIMITED' ? AGAIN : (again(state) ?? false)),
  });
  // That nobody has approved a language yet is no news to whoever is here to do it.
  const found = worthShowing(content, data?.findings ?? [], true);
  const count = (level: 'error' | 'warning') => found.filter((one) => one.level === level).length;
  const [wrong, doubts] = [count('error'), count('warning')];
  const page = `/scenarios/${id}/versions/${n}`;
  return (
    <section className="grid justify-items-start gap-2">
      <h2 className="heading">{t('checker')}</h2>
      <div role="status">
        {data && <p>{wrong > 0 ? t('broken', { count: wrong }) : t('fine', { count: data.size })}</p>}
        {!data && !error && <p className="soft">{checking('walking')}</p>}
      </div>
      <div role="alert" className="empty:hidden">
        {!data && error && <p>{problem(error)}</p>}
      </div>
      {wrong + doubts > 0 && (
        <Button
          control={control('decide.doubts')}
          kind="text"
          label={t('doubts', { count: wrong + doubts })}
          href={`${page}/check`}
        />
      )}
      <Button control={control('decide.readAll')} kind="text" label={t('readAll')} href={`${page}/people`} />
    </section>
  );
}

/** What was decided about this version before, such as why it was sent back. */
function Before({ version: { decisions } }: { version: Version }) {
  const t = useTranslations('studio.judging');
  if (decisions.length === 0) return null;
  return (
    <section data-private>
      <h2 className="heading">{t('before')}</h2>
      <ul className="list">
        {decisions.map(({ at, by, decision, reason }) => (
          <li key={at} className="wrap-anywhere">
            {t(decision === 'approve' ? 'approved' : 'returned', { name: by.name, reason })}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A real visit with exactly this version, and back to this page afterwards. */
function TryIt({ me, version: { id, scenarioId, n, content } }: { me: Me; version: Version }) {
  const t = useTranslations('studio.judging');
  const nameOf = useLanguageName();
  const problem = useProblem();
  const languages = inOrder(Object.keys(content.text)).filter((one) => missingIn(content, one).length === 0);
  const [language, setLanguage] = useState(
    languages.find((one) => one === me.settings.language) ?? languages[0] ?? 'en',
  );
  const { run, busy, error } = useStart(`/reviews/${scenarioId}/${n}`);
  return (
    <section className="grid justify-items-start gap-3">
      {languages.length > 1 && (
        <PickOne
          control={control('decide.tryIn')}
          label={t('tryIn')}
          options={languages.map((value) => ({ value, label: nameOf(value) }))}
          value={language}
          onChange={setLanguage}
        />
      )}
      <Button
        control={control('decide.tryIt')}
        kind="paper"
        label={t('tryIt')}
        onClick={() =>
          busy ||
          void run({ kind: 'preview', versionId: id, language: language as Version['languages'][number]['language'] })
        }
      />
      <p className="small soft">{t('tryNote')}</p>
      <div role="alert" className="empty:hidden">
        {error !== undefined && <p>{problem(error)}</p>}
      </div>
    </section>
  );
}

type YoursProps = { me: Me; version: Version; name: string; onDone: (decision: Decision) => void };

/** The decision itself. It needs a person's own press, and never that of somebody who wrote a part (INV-04, INV-10). */
function Yours({ me, version: one, name, onDone }: YoursProps) {
  const t = useTranslations('studio');
  const nameOf = useLanguageName();
  const data = useQueryClient();
  const { scenarioId: id, n, rev, content, decisions } = one;
  const [decision, setDecision] = useState<Decision>('approve');
  const [why, setWhy] = useState('');
  const [read, setRead] = useState<readonly string[]>([]);
  const [looked, setLooked] = useState<readonly string[]>([]);
  const [isAsked, setAsked] = useState(false);
  const isApproving = decision === 'approve';
  const reason = why.trim();
  const isMissing = {
    why: !reason,
    languages: isApproving && read.length === 0,
    looks: isApproving && looked.length < LOOKS.length,
  };
  const params = { id, n };
  const reload = () => data.invalidateQueries({ queryKey: SCENARIOS });
  const { press, standing, busy, clear } = useCritical('versions.decide', {
    done: (decided) => {
      if (decided) data.setQueryData(versionKey(me, id, n), decided);
      onDone(decision);
      void reload();
    },
    look: async ({ body }) => {
      const now = await call('versions.get', { params });
      const last = now.decisions.at(-1);
      return now.decisions.length > decisions.length && last?.decision === body.decision && last.reason === body.reason;
    },
  });
  const go = async (event: Event) => {
    if (busy) return;
    setAsked(true);
    if (Object.values(isMissing).some(Boolean)) return;
    const languages = isApproving ? (read as Version['decisions'][number]['languages']) : [];
    const end = await press(event, { params, body: { rev, decision, reason, languages } });
    // Then the page brings what is there now, says so, and begins again.
    if (end.at === 'refused' && ['EDIT_CONFLICT', 'INVALID_STATE'].includes(codeOf(end.error) ?? '')) void reload();
  };
  const isNotReady = standing.at === 'refused' && codeOf(standing.error) === 'VALIDATION_FAILED';
  const tick = (all: readonly string[], one: string, on: boolean) =>
    on ? [...all, one] : all.filter((some) => some !== one);
  return (
    <div className="grid gap-4">
      <PickOne
        control={control('decide.decision')}
        label={t('judging.choice')}
        options={[
          { value: 'approve', label: t('judging.safe') },
          { value: 'return', label: t('judging.back', { name }) },
        ]}
        value={decision}
        onChange={(next) => {
          setDecision(next === 'return' ? 'return' : 'approve');
          setAsked(false);
          clear();
        }}
      />
      <TextField
        control={control('decide.why')}
        label={t('judging.why')}
        help={t('judging.whyNote', { name })}
        rows={3}
        value={why}
        wrong={isAsked && isMissing.why ? t('whyNeeded') : undefined}
        onChange={setWhy}
      />
      {isApproving && (
        <>
          <fieldset className="field">
            <legend>{t('judging.read')}</legend>
            {inOrder(Object.keys(content.text)).map((language) => {
              const isReady = missingIn(content, language).length === 0;
              return (
                <Checkbox
                  key={language}
                  control={control('decide.language', language)}
                  label={nameOf(language)}
                  on={read.includes(language)}
                  onChange={(on) => setRead(tick(read, language, on))}
                  wrong={isAsked && isMissing.languages && isReady}
                  disabledWhy={isReady ? undefined : t('judging.notReady')}
                />
              );
            })}
            {isAsked && isMissing.languages && <Wrong words={t('judging.languageNeeded')} />}
          </fieldset>
          <fieldset className="field">
            <legend>{t('judging.looks')}</legend>
            {LOOKS.map((look) => (
              <Checkbox
                key={look}
                control={control('decide.looked', look)}
                label={t(`judging.look.${look}`)}
                on={looked.includes(look)}
                onChange={(on) => setLooked(tick(looked, look, on))}
                wrong={isAsked && isMissing.looks && !looked.includes(look)}
              />
            ))}
            {isAsked && isMissing.looks && <Wrong words={t('judging.looksNeeded')} />}
          </fieldset>
        </>
      )}
      <p>
        <Button
          control={control('decide.do', `${id}.${n}`)}
          label={t(isApproving ? 'judging.approve' : 'judging.sendBack', { n })}
          onClick={({ nativeEvent }) => void go(nativeEvent)}
        />
      </p>
      <p className="small soft">{t('judging.nameStays')}</p>
      <StandingWords standing={standing} refused={isNotReady ? t('judging.languageNotReady') : undefined} />
    </div>
  );
}
