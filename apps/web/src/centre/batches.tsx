'use client';
import type { Batch, Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Checkbox, type Column, OpenDialog, SelectField, Table, TextField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { BATCHES, batches, COURSES, PEOPLE, trainers } from '../api/centre.ts';
import { codeOf, useMe, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { wrongFields } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { ClashChoice } from './clash.tsx';
import { type Saved, saveDraft, useDrafts } from './drafts.ts';

type Values = { name: string; frameworkId: string; trainerIds: string[] };
const savedOf = ({ rev, name, framework, trainers: some }: Batch): Saved<Values> => ({
  rev,
  values: { name, frameworkId: framework.id, trainerIds: some.map(({ id }) => id) },
});

/** The list and the form of the screen BatchEdit. */
export default function Batches() {
  const t = useTranslations('batches');
  const query = useQuery(batches(useMe()));
  const drafts = useDrafts<Values>();
  const [chosen, setChosen] = useState<string>();
  /** The ID of a batch that does not exist yet. It stays until it is saved, so sending twice makes one (API 1). */
  const [fresh, setFresh] = useState<string>();
  const [said, setSaid] = useState('');
  const side = useRef<HTMLElement>(null);
  // On a phone the form is far below the list. It is there only once the list has come, which may be after the press.
  const ready = query.data !== undefined;
  useEffect(() => {
    if (fresh && ready) side.current?.querySelector('input')?.focus();
  }, [fresh, ready]);
  const columns: Column<Batch>[] = [
    { id: 'name', title: t('batch'), phone: 'name', cell: ({ name }) => name },
    {
      ...{ id: 'trainers', title: t('trainers'), phone: 'visit' },
      cell: ({ trainers: some }) => some.map(({ name }) => name).join(', '),
    },
    { id: 'people', title: t('people'), phone: 'reason', number: true, cell: ({ memberCount }) => memberCount },
    {
      ...{ id: 'open', title: t('actions'), quiet: true, phone: 'time' },
      cell: ({ id, name }) => (
        <Button
          control={control('batches.open', id)}
          kind="text"
          label={t('openOne', { name })}
          shown={t('open')}
          href={`/batches/${id}`}
        />
      ),
    },
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="title">{t('title')}</h1>
        <Button
          control={control('batches.new')}
          kind="paper"
          label={t('create')}
          onClick={() => {
            setSaid('');
            setFresh(fresh ?? newId());
          }}
        />
      </div>
      <Gate query={query}>
        {(all) => {
          const batch = all.find(({ id }) => id === chosen) ?? all[0];
          const about = fresh ? undefined : batch;
          return (
            <div className="cols-side">
              <section>
                {all.length === 0 ? (
                  <p>{t('none')}</p>
                ) : (
                  <Table
                    label={t('title')}
                    columns={columns}
                    rows={all}
                    rowId={({ id }) => id}
                    rowName={({ name }) => name}
                    control={control('batches.row')}
                    chosen={fresh ? null : batch?.id}
                    onChoose={({ id }) => {
                      if (id !== batch?.id) setSaid('');
                      setChosen(id);
                      setFresh(undefined);
                    }}
                    onOpen={() => setFresh(undefined)}
                  />
                )}
              </section>
              <aside ref={side} className="grid content-start gap-4">
                {(about || fresh) && (
                  <BatchForm
                    key={about?.id ?? fresh}
                    id={about?.id ?? fresh ?? ''}
                    batch={about}
                    drafts={drafts}
                    onSaid={setSaid}
                    onMade={(id) => {
                      setFresh(undefined);
                      setChosen(id);
                    }}
                  />
                )}
                <div role="status" className="empty:hidden">
                  {said && <p>{said}</p>}
                </div>
              </aside>
            </div>
          );
        }}
      </Gate>
    </>
  );
}

type BatchFormProps = {
  id: string;
  /** Nothing: a new one. */
  batch: Batch | undefined;
  drafts: ReturnType<typeof useDrafts<Values>>;
  onSaid: (words: string) => void;
  onMade: (id: string) => void;
};

function BatchForm({ id, batch, drafts, onSaid, onMade }: BatchFormProps) {
  const t = useTranslations('batches');
  const me = useMe();
  const data = useQueryClient();
  const send = useSend();
  const problem = useProblem();
  const { data: courses = [] } = useQuery(COURSES);
  const { data: known = [] } = useQuery(trainers(me));
  const start: Saved<Values> = batch
    ? savedOf(batch)
    : { rev: 0, values: { name: '', frameworkId: courses[0]?.id ?? '', trainerIds: [] } };
  const draft = drafts.of(id, start);
  const { name, trainerIds } = draft.values;
  // A new one that was begun before the courses had come.
  const frameworkId = draft.values.frameworkId || start.values.frameworkId;
  const [noName, setNoName] = useState(false);

  const again = () => data.invalidateQueries({ queryKey: BATCHES });
  /** The list shows it at once, and then asks what else has changed. */
  const show = (saved: Batch) => {
    data.setQueryData(batches(me).queryKey, (all) => all?.map((one) => (one.id === saved.id ? saved : one)));
    void again();
    void data.invalidateQueries({ queryKey: PEOPLE });
  };
  const save = useAction(async () => {
    onSaid('');
    setNoName(name.trim() === '');
    if (name.trim() === '') return;
    if (!batch) {
      await send('batches.create', { body: { id, name: name.trim(), frameworkId, trainerIds, memberIds: [] } });
      await again();
      drafts.drop(id);
      onMade(id);
    } else {
      const end = await saveDraft(draft, {
        send: async (rev, changes) => {
          const saved = await send('batches.update', { params: { id }, body: { rev, ...changes } });
          show(saved);
          return savedOf(saved);
        },
        load: async () => {
          const now = await call('batches.get', { params: { id } });
          show(now);
          return savedOf(now);
        },
      });
      if ('chooseFirst' in end) return drafts.put(id, end.chooseFirst);
      drafts.settle(id, draft, end.saved);
    }
    onSaid(t('saved', { name: name.trim() }));
  });
  const [asking, setAsking] = useState(false);
  const archive = useAction(async () => {
    onSaid('');
    await send('batches.archive', { params: { id } });
    setAsking(false);
    await again();
    void data.invalidateQueries({ queryKey: PEOPLE });
    drafts.drop(id);
    onSaid(t('archived', { name: batch?.name ?? '' }));
  });
  const change = (some: Partial<Values>) => {
    save.clear();
    setNoName(false);
    drafts.change(id, start, some);
  };

  const fields = wrongFields(save.error);
  const reasons = [...fields.values()];
  const wrongTrainers = reasons.includes('needs_a_trainer')
    ? t('keepsTrainer')
    : reasons.includes('trainer_and_trainee')
      ? t('bothRoles')
      : undefined;
  const wrongName = noName ? t('noName') : fields.has('name') ? problem(save.error) : undefined;
  const wrong = wrongTrainers || wrongName ? undefined : save.error;

  const choices = trainerChoices(known, batch);
  const nameOf = (one: string) => choices.find((some) => some.id === one)?.name ?? '';
  const courseName = (one: string) => {
    const course =
      courses.find((some) => some.id === one) ?? (batch?.framework.id === one ? batch.framework : undefined);
    return course ? t('courseName', { code: course.code, version: course.version }) : '';
  };
  const words = (key: keyof Values, values: Values[keyof Values]) =>
    Array.isArray(values) ? values.map(nameOf).join(', ') : key === 'frameworkId' ? courseName(values) : values;
  const labels = { name: t('name'), frameworkId: t('course'), trainerIds: t('trainers') };
  return (
    <>
      <h2 className="heading">{batch?.name ?? t('create')}</h2>
      <TextField
        control={control('batches.name')}
        label={labels.name}
        wrong={wrongName}
        value={name}
        onChange={(next) => change({ name: next })}
      />
      <SelectField
        control={control('batches.course')}
        label={labels.frameworkId}
        options={courseOptions(courses, batch).map(({ id: value }) => ({ value, label: courseName(value) }))}
        value={frameworkId}
        onChange={(next) => change({ frameworkId: next })}
      />
      <fieldset className="field">
        <legend>{labels.trainerIds}</legend>
        {choices.length === 0 && <p>{t('noTrainers')}</p>}
        {choices.map((one) => (
          <Checkbox
            key={one.id}
            control={control('batches.trainer', one.id)}
            label={one.name}
            on={trainerIds.includes(one.id)}
            onChange={(on) =>
              change({ trainerIds: on ? [...trainerIds, one.id] : trainerIds.filter((other) => other !== one.id) })
            }
          />
        ))}
      </fieldset>
      <ClashChoice name="batches.settle" draft={draft} label={(key) => labels[key]} words={words} onChoose={change} />
      <div role="alert" className="empty:hidden">
        {wrongTrainers && <p>{wrongTrainers}</p>}
        {wrong !== undefined && <p>{problem(wrong)}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          control={control(batch ? 'batches.save' : 'batches.create')}
          label={t('save')}
          onClick={() => void save.run()}
        />
        {batch && (
          <Button
            control={control('batches.openArchive')}
            kind="text"
            label={t('archiveOne', { name: batch.name })}
            shown={t('archive')}
            onClick={() => {
              archive.clear();
              setAsking(true);
            }}
          />
        )}
      </div>
      {batch && asking && (
        <OpenDialog
          title={t('archiveTitle', { name: batch.name })}
          says={t('archiveSays')}
          returnTo={() => document.querySelector<HTMLElement>('[data-control="batches.openArchive"]')}
          onClose={() => setAsking(false)}
          acts={
            <>
              <Button
                control={control('batches.archive')}
                kind="final"
                label={t('archiveOne', { name: batch.name })}
                onClick={() => void archive.run()}
              />
              <Button
                control={control('batches.keep')}
                kind="paper"
                label={t('keep', { name: batch.name })}
                onClick={() => setAsking(false)}
              />
            </>
          }
        >
          <div role="alert" className="empty:hidden">
            {archive.error !== undefined && (
              <p>
                {codeOf(archive.error) === 'HAS_OPEN_WORK'
                  ? t('closeFirst', { count: openIn(archive.error) })
                  : problem(archive.error)}
              </p>
            )}
          </div>
        </OpenDialog>
      )}
    </>
  );
}

/** Whoever can train a batch, and whoever does already, even if they are no trainer any more. */
function trainerChoices(known: readonly Person[], batch: Batch | undefined): { id: string; name: string }[] {
  const others = batch?.trainers.filter(({ id }) => !known.some((one) => one.id === id)) ?? [];
  return [...known.map(({ id, name }) => ({ id, name })), ...others];
}
const courseOptions = (courses: readonly { id: string }[], batch: Batch | undefined): { id: string }[] =>
  batch && !courses.some(({ id }) => id === batch.framework.id) ? [batch.framework, ...courses] : [...courses];

/** How many assignments are still open, as the API says. */
function openIn(error: unknown): number {
  const details: unknown = Reflect.get(Object(error), 'details');
  const assignments: unknown = Reflect.get(Object(details), 'assignments');
  return Array.isArray(assignments) ? assignments.length : 0;
}
