'use client';
import type { AnswerOf, CentreRole } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, SelectField, TextField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call, type Sends } from '../api/call.ts';
import { cardsOf } from '../api/cards.ts';
import { BATCHES, batches, PEOPLE } from '../api/centre.ts';
import { useCritical } from '../api/critical.ts';
import { codeOf, useMe } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { wrongFields } from '../door/form.ts';
import { Gate } from '../shell/gate.tsx';
import { type Line, type Problem, readLines } from './lines.ts';
import { loginOf } from './person.ts';
import { StandingWords } from './standing.tsx';

/** What the invited people will be, with the words on the button for them. */
const KINDS = [
  ['trainees', 'sendTrainees', 'trainee'],
  ['trainers', 'sendTrainers', 'trainer'],
  ['reviewers', 'sendReviewers', 'reviewer'],
  ['supervisors', 'sendSupervisors', 'supervisor'],
  ['assessors', 'sendAssessors', 'assessor'],
] as const satisfies readonly (readonly [string, string, CentreRole])[];

type Invitation = Sends<'people.invite'>['body']['people'][number];
const most = LIMITS.invite;
/** Said one below the other. More than these would hide the list itself. */
const SAID = 5;

/** The list of names of the screen Invite, and what happens with it. */
export default function InviteForm() {
  const query = useQuery(batches(useMe()));
  return (
    <Gate query={query}>{(all) => <Invite batches={all.map(({ id, name }) => ({ value: id, label: name }))} />}</Gate>
  );
}

function Invite({ batches: options }: { batches: { value: string; label: string }[] }) {
  const t = useTranslations('invite');
  const me = useMe();
  const data = useQueryClient();
  const router = useRouter();
  const [chosen, setChosen] = useState<string>(KINDS[0][0]);
  const [batchId, setBatchId] = useState(options[0]?.value ?? '');
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState<string>();
  const [wrongBatch, setWrongBatch] = useState<string>();
  const [kind, button, role] = KINDS.find(([one]) => one === chosen) ?? KINDS[0];
  const staff = role !== 'trainee';
  const lines = readLines(text, staff);
  const box = useRef<HTMLDivElement>(null);
  /** The same people keep their IDs, so sending them again never invites anybody twice (API 1). */
  const given = useRef<{ who: string; ids: string[] }>({ who: '', ids: [] });

  const { press, standing, clear } = useCritical('people.invite', {
    done: (answer: AnswerOf<'people.invite'> | undefined) => {
      const cards = (answer?.people ?? []).flatMap(({ person, code }) =>
        code === undefined ? [] : [{ id: person.id, name: person.name, login: loginOf(person), code }],
      );
      data.setQueryData(cardsOf(me).queryKey, { cards, lost: cards.length === 0 });
      void data.invalidateQueries({ queryKey: PEOPLE });
      void data.invalidateQueries({ queryKey: BATCHES });
      router.replace('/centre/people/invite/cards');
    },
    // All or nobody: whoever finds the first one has found them all.
    look: async ({ body }) => {
      const [first] = body.people;
      if (!first) return false;
      return call('people.get', { params: { id: first.id } }).then(
        () => true,
        (error) => {
          if (codeOf(error) === 'NOT_FOUND') return false;
          throw error;
        },
      );
    },
  });

  /** Says what is wrong, and puts the person at that line. */
  const show = (words: string, at?: Line) => {
    setWrong(words);
    const field = box.current?.querySelector('textarea');
    if (!field) return;
    field.focus();
    if (!at) return;
    const before = field.value
      .split('\n')
      .slice(0, at.n - 1)
      .join('\n').length;
    const start = at.n === 1 ? 0 : before + 1;
    field.setSelectionRange(start, start + (field.value.split('\n')[at.n - 1]?.length ?? 0));
  };
  const say = (line: Line, why: Problem | 'inUse' | 'otherwise') =>
    t('line', { line: line.n, text: line.text, why: t(why) });

  const invite = async (click: Event) => {
    const bad = lines.flatMap((line) => (line.problem ? [{ line, words: say(line, line.problem) }] : []));
    if (lines.length === 0) return show(t(staff ? 'noEmails' : 'noNames'));
    if (bad.length > 0)
      return show([t('nobody'), ...bad.slice(0, SAID).map(({ words }) => words)].join('\n'), bad[0]?.line);
    if (lines.length > most) return show(t('tooMany', { most, count: lines.length }));
    const who = JSON.stringify([role, batchId, lines.map(({ name, email }) => [name, email])]);
    if (given.current.who !== who) given.current = { who, ids: lines.map(newId) };
    const people = lines.map(
      ({ name, email }, i): Invitation => ({
        ...{ id: given.current.ids[i] ?? newId(), name, roles: [role] },
        ...(email === undefined ? { batchId } : { email }),
      }),
    );
    const end = await press(click, { body: { people } });
    if (end.at !== 'refused') return;
    // What only the API can know: an email that is in use, or a batch that is full.
    const fields = [...wrongFields(end.error)].map(([field, problem]) => [...field.split('.'), problem]);
    const [ofBatch] = fields.filter(([, , what]) => what === 'batchId');
    const ofLines = fields.flatMap(([, n, what, problem]) => {
      const line = lines[Number(n)];
      return line && what !== 'batchId'
        ? [{ line, words: say(line, problem === 'in_use' ? 'inUse' : 'otherwise') }]
        : [];
    });
    if (ofLines.length > 0) {
      clear();
      show([t('nobody'), ...ofLines.map(({ words }) => words)].join('\n'), ofLines[0]?.line);
    } else if (ofBatch) {
      clear();
      const why = ofBatch.at(-1);
      setWrongBatch(t(why === 'archived' ? 'archived' : why === 'full' ? 'full' : 'otherwise'));
    }
  };

  const changed = () => {
    setWrong(undefined);
    setWrongBatch(undefined);
    clear();
  };
  const noBatch = !staff && options.length === 0;
  return (
    <div className="cols-side">
      <section className="form">
        <SelectField
          control={control('invite.kind')}
          label={t('kind')}
          options={KINDS.map(([value]) => ({ value, label: t(value) }))}
          value={kind}
          onChange={(next) => {
            changed();
            setChosen(next);
          }}
        />
        {noBatch && (
          <div className="grid justify-items-start gap-2">
            <p>{t('noBatch')}</p>
            <Button control={control('invite.toBatches')} label={t('toBatches')} href="/centre/batches" />
          </div>
        )}
        {!staff && !noBatch && (
          <SelectField
            control={control('invite.batch')}
            label={t('batch')}
            wrong={wrongBatch}
            options={options}
            value={batchId}
            onChange={(next) => {
              changed();
              setBatchId(next);
            }}
          />
        )}
        {!noBatch && (
          <>
            <div ref={box} className="lines">
              <TextField
                control={control('invite.names')}
                label={t(staff ? 'emails' : 'names')}
                help={t(staff ? 'emailsHelp' : 'namesHelp', { most })}
                wrong={wrong}
                rows={6}
                value={text}
                onChange={(next) => {
                  changed();
                  setText(next);
                }}
              />
            </div>
            {/* Not the button of a form: Enter in a field must never invite anybody (INV-10). */}
            <div>
              <Button
                control={control('invite.send')}
                label={t(button, { count: lines.length })}
                onClick={(event) => void invite(event.nativeEvent)}
              />
            </div>
            <StandingWords standing={standing} />
          </>
        )}
      </section>
      <aside className="card">
        <h2 className="heading">{t('happens')}</h2>
        <p>{t(staff ? 'happensStaff' : 'happensTrainees')}</p>
        <p>{t('adults')}</p>
      </aside>
    </div>
  );
}
