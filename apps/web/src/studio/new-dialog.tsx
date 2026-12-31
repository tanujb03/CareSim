'use client';
import type { Scenario } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, OpenDialog, PickOne, SelectField, TextField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { useMe, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { useProblem } from '../language/problems.ts';
import { SCENARIOS, scenarios } from './data.ts';
import { newestOf } from './life.ts';

type How = 'empty' | 'copy' | 'example';

/** "New scenario" (screen Scenarios): empty, from any scenario here, or from one that is open to trainees. */
export default function NewDialog({ returnTo, onClose }: { returnTo: () => HTMLElement | null; onClose: () => void }) {
  const t = useTranslations('studio.start');
  const problem = useProblem();
  const me = useMe();
  const send = useSend();
  const data = useQueryClient();
  const router = useRouter();
  const { data: all = [] } = useQuery(scenarios(me, 'all', '', []));
  const [how, setHow] = useState<How>('empty');
  const [from, setFrom] = useState('');
  const [name, setName] = useState('');
  const [isTried, setTried] = useState(false);
  // The same one if it is pressed again after a lost answer.
  const [id] = useState(newId);

  const examples = all.filter(({ live }) => live !== undefined);
  const known = how === 'example' ? examples : how === 'copy' ? all : [];
  const chosen = known.find((one) => one.id === from);
  const given = name.trim();
  const nameWrong = !given ? t('nameNeeded') : [...given].length > LIMITS.name ? t('nameLong') : undefined;
  const whichWrong = how !== 'empty' && !chosen ? t('whichNeeded') : undefined;

  const make = useAction(async () => {
    setTried(true);
    if (nameWrong || whichWrong) return;
    const copyFrom = chosen && (await versionToCopy(chosen, how));
    const made = await send('scenarios.create', {
      body: { id, title: { en: given }, ...(copyFrom ? { copyFrom } : {}) },
    });
    void data.invalidateQueries({ queryKey: SCENARIOS });
    router.push(`/scenarios/${made.id}/versions/1/people`);
  });
  const options = [
    { value: 'empty', label: t('empty') },
    ...(all.length > 0 ? [{ value: 'copy', label: t('copy') }] : []),
    ...(examples.length > 0 ? [{ value: 'example', label: t('example') }] : []),
  ];
  return (
    <OpenDialog
      title={t('title')}
      says={t('says')}
      returnTo={returnTo}
      onClose={onClose}
      acts={
        <>
          <Button control={control('scenario.create.make')} label={t('make')} onClick={() => void make.run()} />
          <Button control={control('scenario.create.leave')} kind="paper" label={t('leave')} onClick={onClose} />
        </>
      }
    >
      <PickOne
        control={control('scenario.create.how')}
        label={t('how')}
        options={options}
        value={how}
        onChange={(next) => setHow(next === 'copy' || next === 'example' ? next : 'empty')}
      />
      {how !== 'empty' && (
        <SelectField
          control={control('scenario.create.from')}
          label={t('which')}
          options={[{ value: '', label: t('choose') }, ...known.map((one) => ({ value: one.id, label: one.title.en }))]}
          value={chosen ? from : ''}
          wrong={isTried ? whichWrong : undefined}
          onChange={setFrom}
        />
      )}
      <TextField
        control={control('scenario.create.name')}
        label={t('name')}
        autoComplete="off"
        value={name}
        wrong={isTried ? nameWrong : undefined}
        onChange={setName}
      />
      <div role="alert" className="empty:hidden">
        {make.error !== undefined && <p>{problem(make.error)}</p>}
      </div>
    </OpenDialog>
  );
}

/** The API copies a version by its own ID. Of an example, the one trainees have; of any other, the newest. */
async function versionToCopy(one: Scenario, how: How): Promise<string> {
  const n = (how === 'example' ? one.live : undefined) ?? newestOf(one);
  return (await call('versions.get', { params: { id: one.id, n } })).id;
}
