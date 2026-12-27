'use client';
import { type Assignment, dayInIndia } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { recordedOn } from '@caresim/lang';
import { Button, Checkbox, DatePicker, PickOne, SelectField, Switch, TextField, TriangleAlertIcon } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFormatter, useLocale, useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { CallFailed, call } from '../api/call.ts';
import { batch, batches, centre } from '../api/centre.ts';
import { useMe, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { ClashChoice } from '../centre/clash.tsx';
import { type Draft, saveDraft } from '../centre/drafts.ts';
import { useLanguageName } from '../centre/languages.ts';
import { wrongFields } from '../door/form.ts';
import { useDueDay } from '../language/day.ts';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { ASSIGNMENTS, assignment, languagesOf, liveScenarios } from './data.ts';
import { bodyOf, fitting, keeping, savedOf, type Values } from './values.ts';

const WEEK = 7 * 86_400_000;
/** As the screen offers them. A centre with another number has that one too. */
const TRIES = [1, 2, 3, 5];
const SOME = 'some:';

/** The screen AssignmentNew: a new one, or a draft that was saved. */
export default function SetVisit({ draft }: { draft: string | undefined }) {
  const [mine] = useState(newId);
  // Saving a new one puts it in the address. The form stays as it is then, with what it has just said.
  if (draft === undefined || draft === mine) return <Form key={mine} id={mine} saved={undefined} />;
  return <GoOn key={draft} id={draft} />;
}

function GoOn({ id }: { id: string }) {
  return <Gate query={useQuery(assignment(useMe(), id))}>{(saved) => <Form id={id} saved={saved} />}</Gate>;
}

function Form({ id, saved: loaded }: { id: string; saved: Assignment | undefined }) {
  const t = useTranslations('assignments');
  const all = useTranslations();
  const me = useMe();
  const router = useRouter();
  const data = useQueryClient();
  const send = useSend();
  const problem = useProblem();
  const locale = useLocale();
  const format = useFormatter();
  const day = useDueDay();
  const languageName = useLanguageName();

  const { data: live = [], isSuccess: hasScenarios } = useQuery(liveScenarios(me));
  const { data: known = [], isSuccess: hasBatches } = useQuery(batches(me));
  const { data: ours } = useQuery(centre(me));
  // Only batches they train, also for somebody who is a manager too (API 4.5).
  const mine = known.filter(({ trainers }) => trainers.some((one) => one.id === me.active?.id));

  /** What the API has. Nothing: it was never saved. */
  const [saved, setSaved] = useState(loaded);
  const [draft, setDraft] = useState<Draft<Values>>(() => {
    const base = loaded
      ? savedOf(loaded)
      : {
          rev: 0,
          values: {
            ...{ batchId: '', recipientIds: null, mode: 'guided' as const, languages: [], inputs: 'both' as const },
            ...{ due: dayInIndia(new Date(Date.now() + WEEK)), limit: null, camera: 'off' as const, supervised: false },
          },
        };
    return { base, values: base.values };
  });
  const [picked, setPicked] = useState<string>();
  const [touched, setTouched] = useState(false);
  const [search, setSearch] = useState('');
  /** They looked at the list of people and went on. */
  const [left, setLeft] = useState(false);
  const [said, setSaid] = useState('');

  const scenario = live.find((one) => one.id === picked) ?? live[0];
  const { data: ready } = useQuery(
    languagesOf(me, saved ? (saved.scenarioId ?? '') : (scenario?.id ?? ''), saved?.version ?? scenario?.n ?? 0),
  );
  const offered = (ours?.languages ?? []).map((code) => {
    const isReady = ready?.some((one) => one.language === code && one.approved);
    // As long as that is not known, nothing is said about a language. The API looks at it in any case.
    return { code, isReady, isKnown: ready !== undefined };
  });
  const batchId = draft.values.batchId || (mine[0]?.id ?? '');
  // Until somebody ticks one: every language that is ready.
  const languages =
    saved || touched ? draft.values.languages : offered.flatMap(({ code, isReady }) => (isReady ? [code] : []));
  const limit = draft.values.limit ?? ours?.independentLimit ?? 3;
  const values: Values = { ...draft.values, batchId, languages, limit };
  const sent = fitting(values);
  const { mode, recipientIds, due, camera, inputs, supervised } = values;

  const { data: group } = useQuery({ ...batch(me, batchId), enabled: batchId !== '' });
  const members = group?.members ?? [];
  const nameOfBatch = mine.find((one) => one.id === batchId)?.name ?? '';
  const today = dayInIndia(new Date());
  const reached = recipientIds === null ? members : members.filter((one) => recipientIds.includes(one.id));

  const change = (some: Partial<Values>) => {
    clear();
    setSaid('');
    setDraft((now) => ({ ...now, values: { ...now.values, ...some } }));
  };
  const isMissing = languages.length === 0 || (recipientIds !== null && recipientIds.length === 0) || due < today;

  /** Saves what stands here. Gives it back, or nothing if this person has to choose first. */
  async function keep(): Promise<Assignment | undefined> {
    if (!saved) {
      if (!scenario) return undefined;
      const { limit: tries, recipientIds: some, ...body } = sent;
      const made = await send('assignments.create', {
        body: {
          ...{ ...body, id, scenarioId: scenario.id, version: scenario.n, hints: mode === 'guided' },
          ...(tries === null ? {} : { limit: tries }),
          ...(some === null ? {} : { recipientIds: some }),
        },
      });
      setSaved(made);
      setDraft({ base: savedOf(made), values: keeping(savedOf(made).values, draft.values) });
      return made;
    }
    let last = saved;
    const end = await saveDraft(
      { ...draft, values: sent },
      {
        send: async (rev, changes) => {
          last = await send('assignments.update', { params: { id }, body: { rev, ...bodyOf(changes) } });
          return savedOf(last);
        },
        load: async () => {
          last = await call('assignments.get', { params: { id } });
          return savedOf(last);
        },
      },
    );
    if ('chooseFirst' in end) {
      setDraft({ ...end.chooseFirst, values: keeping(end.chooseFirst.values, draft.values) });
      return undefined;
    }
    setSaved(last);
    setDraft({ base: end.saved, values: keeping(end.saved.values, draft.values) });
    return last;
  }
  const [tried, setTried] = useState(false);
  const { run, error, clear } = useAction(async (andOpen: boolean) => {
    setSaid('');
    setTried(true);
    if (isMissing) return;
    const kept = await keep();
    if (!kept) return;
    if (andOpen) await send('assignments.open', { params: { id } });
    void data.invalidateQueries({ queryKey: ASSIGNMENTS });
    if (andOpen) router.push(`/assignments/${id}`);
    else {
      setSaid(t('draftSaved'));
      // Loading the page again goes on with this draft.
      window.history.replaceState(null, '', `/assignments/new?draft=${id}`);
    }
  });

  const wrong = wrongFields(error);
  const notReady: unknown =
    error instanceof CallFailed && error.code === 'LANGUAGE_NOT_READY' ? error.details?.languages : [];
  const isRefused = (code: string) => Array.isArray(notReady) && notReady.includes(code);
  const wrongDay = due < today || wrong.has('due') ? t('passed') : undefined;
  const nobody = recipientIds?.length === 0 ? t('chooseSomebody') : undefined;
  const wrongPeople = tried || left ? nobody : undefined;
  const wrongLanguages = tried && languages.length === 0 ? t('chooseLanguage') : undefined;

  const list = (words: readonly string[]) => format.list([...words], { type: 'conjunction' });
  const title = saved?.title ?? titleIn(scenario?.title, locale);
  const everyoneOrSome =
    recipientIds === null
      ? t('everyone', { name: nameOfBatch })
      : t('sumSome', { count: reached.length, name: nameOfBatch });
  const labels: Record<keyof Values, string> = {
    ...{ batchId: t('for'), recipientIds: t('trainee'), mode: t('kind'), languages: t('languages') },
    ...{ inputs: t('answerBy'), due: t('due'), limit: t('tries'), camera: t('camera'), supervised: t('inClass') },
  };
  const nameOf = (one: string) => members.find((some) => some.id === one)?.name ?? '';
  const say = (key: keyof Values, value: Values[keyof Values]): string => {
    if (key === 'batchId') return mine.find((one) => one.id === value)?.name ?? '';
    if (key === 'recipientIds')
      return Array.isArray(value) ? value.map(nameOf).join(', ') : t('everyone', { name: nameOfBatch });
    if (key === 'languages') return Array.isArray(value) ? value.map(languageName).join(', ') : '';
    if (key === 'due') return day(String(value)).words;
    if (typeof value === 'boolean') return all(value ? 'activity.yes' : 'activity.no');
    return value === null || typeof value === 'number' ? String(value ?? '') : t(value as 'guided');
  };

  if (hasBatches && mine.length === 0) return <Nothing words={all('batches.noneOfYours')} />;
  if (hasScenarios && !saved && live.length === 0) return <Nothing words={t('noScenario')} />;
  const q = search.trim().toLowerCase();
  const found = members.filter(({ name }) => name.toLowerCase().includes(q));
  return (
    <>
      <h1 className="title">{t('set')}</h1>
      <div className="cols-side">
        <section className="grid content-start gap-6">
          <div className="form">
            <SelectField
              control={control('assignment.create.scenario')}
              label={t('which')}
              options={
                saved
                  ? [{ value: 'saved', label: t('version', { title: saved.title, n: saved.version }) }]
                  : live.map((one) => ({
                      value: one.id,
                      label: t('version', { title: titleIn(one.title, locale), n: one.n }),
                    }))
              }
              value={saved ? 'saved' : (scenario?.id ?? '')}
              onChange={(next) => {
                clear();
                setPicked(next);
                setTouched(false);
              }}
            />
            <div className="form-half">
              <SelectField
                control={control('assignment.create.batch')}
                label={labels.batchId}
                options={mine.flatMap((one) => [
                  { value: one.id, label: t('everyone', { name: one.name }) },
                  { value: `${SOME}${one.id}`, label: t('some', { name: one.name }) },
                ])}
                value={recipientIds === null ? batchId : `${SOME}${batchId}`}
                onChange={(next) => {
                  const some = next.startsWith(SOME);
                  setSearch('');
                  setLeft(false);
                  change({ batchId: next.replace(SOME, ''), recipientIds: some ? [] : null });
                }}
              />
              <DatePicker
                control={control('assignment.create.dueDate')}
                label={labels.due}
                value={due}
                earliest={today}
                locale={locale}
                wrong={wrongDay}
                onChange={(next) => change({ due: next })}
              />
            </div>
            {recipientIds !== null && (
              <fieldset
                className="field"
                onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setLeft(true)}
              >
                <legend>{labels.recipientIds}</legend>
                <TextField
                  control={control('assignment.create.search')}
                  label={t('search')}
                  autoComplete="off"
                  value={search}
                  onChange={setSearch}
                />
                <div className="people-to-tick">
                  {group && found.length === 0 && <p className="py-3">{all('people.none')}</p>}
                  {found.map((one) => (
                    <Checkbox
                      key={one.id}
                      control={control('assignment.create.person', one.id)}
                      label={one.name}
                      on={recipientIds.includes(one.id)}
                      onChange={(on) =>
                        change({
                          recipientIds: on ? [...recipientIds, one.id] : recipientIds.filter((id) => id !== one.id),
                        })
                      }
                    />
                  ))}
                </div>
                <p className="small soft">{t('chosen', { count: recipientIds.length })}</p>
                <div role="alert" className="empty:hidden">
                  {wrongPeople && <Wrong words={wrongPeople} />}
                </div>
              </fieldset>
            )}
            <PickOne
              control={control('assignment.create.kind')}
              label={labels.mode}
              options={[
                { value: 'guided', label: t('guided'), note: t('guidedSays') },
                { value: 'independent', label: t('independent'), note: t('independentSays') },
              ]}
              value={mode}
              onChange={(next) => change({ mode: next as Values['mode'] })}
            />
            <div className="form-half">
              <fieldset className="field">
                <legend>{labels.languages}</legend>
                {offered.map(({ code, isReady, isKnown }) => (
                  <Checkbox
                    key={code}
                    control={control('assignment.create.language', code)}
                    label={languageName(code)}
                    note={isRefused(code) ? all('errors.LANGUAGE_NOT_READY') : undefined}
                    disabledWhy={isReady || !isKnown ? undefined : all('errors.LANGUAGE_NOT_READY')}
                    on={languages.includes(code)}
                    onChange={(on) => {
                      setTouched(true);
                      change({ languages: on ? [...languages, code] : languages.filter((other) => other !== code) });
                    }}
                  />
                ))}
                <div role="alert" className="empty:hidden">
                  {wrongLanguages && <Wrong words={wrongLanguages} />}
                </div>
              </fieldset>
              <SelectField
                control={control('assignment.create.inputs')}
                label={labels.inputs}
                options={(['both', 'voice', 'text'] as const).map((value) => ({ value, label: t(value) }))}
                value={inputs}
                onChange={(next) => change({ inputs: next as Values['inputs'] })}
              />
            </div>
          </div>
          <ClashChoice
            name="assignment.create.settle"
            draft={draft}
            label={(key) => labels[key]}
            words={say}
            onChoose={change}
          />
        </section>
        <aside className="grid content-start gap-4">
          {mode === 'independent' && (
            <>
              <h2 className="heading">{t('forIndependent')}</h2>
              <SelectField
                control={control('assignment.create.tries')}
                label={labels.limit}
                options={[...new Set([...TRIES, limit])]
                  .sort((a, b) => a - b)
                  .map((n) => ({ value: String(n), label: String(n) }))}
                value={String(limit)}
                onChange={(next) => change({ limit: Number(next) })}
              />
              <SelectField
                control={control('assignment.create.camera')}
                label={labels.camera}
                help={t('agree')}
                options={(['off', 'presence', 'presence_photo'] as const).map((value) => ({ value, label: t(value) }))}
                value={camera}
                onChange={(next) => change({ camera: next as Values['camera'] })}
              />
              <Switch
                control={control('assignment.create.inClass')}
                label={labels.supervised}
                on={supervised}
                onChange={(on) => change({ supervised: on })}
              />
            </>
          )}
          <p>{t('told')}</p>
          <div className="card">
            <h2 className="work-label">{t('recorded')}</h2>
            <ul className="grid list-disc gap-1 pl-6">
              {recordedOn(sent).map((what) => (
                <li key={what}>{all(`recorded.${what}`)}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
      <div className="grid gap-3">
        {/* Who, what, until when and in which languages, before anybody is told. Nothing while a part of it is missing. */}
        <p role="status">
          {nobody ??
            (group && reached.length === 0
              ? t('nobodyGets')
              : isMissing
                ? undefined
                : t('sum', {
                    ...{ who: everyoneOrSome, visit: title, day: day(due).within },
                    languages: list(languages.map(languageName)),
                  }))}
        </p>
        <div role="alert" className="empty:hidden">
          {error !== undefined && !wrong.has('due') && <p>{problem(error)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            control={control('assignment.create.open')}
            label={
              nobody
                ? t('open')
                : recipientIds === null
                  ? t('openTo', { name: nameOfBatch })
                  : t('openToSome', { count: reached.length })
            }
            disabledWhy={nobody}
            onClick={() => void run(true)}
          />
          <Button
            control={control('assignment.create.saveDraft')}
            kind="paper"
            label={t('saveDraft')}
            onClick={() => void run(false)}
          />
          <span role="status">{said}</span>
        </div>
      </div>
    </>
  );
}

function titleIn(title: Record<string, string> | undefined, locale: string): string {
  return title?.[locale] ?? title?.en ?? '';
}

/** As under every other field. */
function Wrong({ words }: { words: string }) {
  return (
    <span className="wrong">
      <TriangleAlertIcon />
      {words}
    </span>
  );
}

function Nothing({ words }: { words: string }) {
  const t = useTranslations('assignments');
  return (
    <>
      <h1 className="title">{t('set')}</h1>
      <p>{words}</p>
    </>
  );
}
