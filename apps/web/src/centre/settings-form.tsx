'use client';
import type { Centre } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Checkbox, SelectField, TextField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { ACTIVITY, centre, lastChange } from '../api/centre.ts';
import { ME, useMe, useSend } from '../api/data.ts';
import { wrongFields } from '../door/form.ts';
import { useDate } from '../language/day.ts';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { ClashChoice } from './clash.tsx';
import { type Saved, saveDraft, useDrafts } from './drafts.ts';
import { offeredTo, useLanguageName } from './languages.ts';

type Values = Pick<Centre, 'name' | 'languages' | 'keepMonths' | 'independentLimit' | 'trainersPublishDirectly'>;
const savedOf = ({ rev, name, languages, keepMonths, independentLimit, trainersPublishDirectly }: Centre) =>
  ({
    rev,
    values: { name, languages, keepMonths, independentLimit, trainersPublishDirectly },
  }) satisfies Saved<Values>;

/** As the screen offers them. A centre that has another one keeps it. */
const MONTHS = [6, 12, 24];
const TRIES = [1, 2, 3];
/** What can be chosen, and what is chosen already. */
const among = (offered: readonly number[], now: number) =>
  [...new Set([...offered, now])].sort((a, b) => a - b).map(String);

/** The form of the screen CentreSettings. */
export default function SettingsForm() {
  return <Gate query={useQuery(centre(useMe()))}>{(now) => <Settings centre={now} />}</Gate>;
}

function Settings({ centre: now }: { centre: Centre }) {
  const t = useTranslations('settings');
  const activity = useTranslations('activity');
  const me = useMe();
  const data = useQueryClient();
  const send = useSend();
  const problem = useProblem();
  const date = useDate();
  const { data: last } = useQuery(lastChange(me));
  const drafts = useDrafts<Values>();
  const [done, setDone] = useState(false);
  const [missing, setMissing] = useState<'name' | 'languages'>();
  const { id } = now;
  const saved = savedOf(now);
  const draft = drafts.of(id, saved);
  const { name, languages, keepMonths, independentLimit, trainersPublishDirectly } = draft.values;

  const show = (fresh: Centre) => {
    data.setQueryData(centre(me).queryKey, fresh);
    void data.invalidateQueries({ queryKey: ACTIVITY });
    // The name of the centre stands in the frame.
    void data.invalidateQueries({ queryKey: ME.queryKey });
  };
  const { run, error, clear } = useAction(async () => {
    setDone(false);
    const lacks = name.trim() === '' ? 'name' : languages.length === 0 ? 'languages' : undefined;
    setMissing(lacks);
    if (lacks) return;
    const end = await saveDraft(draft, {
      send: async (rev, changes) => {
        const fresh = await send('centre.update', { body: { rev, ...changes } });
        show(fresh);
        return savedOf(fresh);
      },
      load: async () => {
        const fresh = await call('centre.get', {});
        show(fresh);
        return savedOf(fresh);
      },
    });
    if ('chooseFirst' in end) return drafts.put(id, end.chooseFirst);
    drafts.settle(id, draft, end.saved);
    setDone(true);
  });
  const change = (some: Partial<Values>) => {
    clear();
    setDone(false);
    setMissing(undefined);
    drafts.change(id, saved, some);
  };

  const labels: Record<keyof Values, string> = {
    name: t('name'),
    languages: t('languages'),
    keepMonths: t('keep'),
    independentLimit: t('tries'),
    trainersPublishDirectly: t('publish'),
  };
  const languageName = useLanguageName();
  const words = (key: keyof Values, value: Values[keyof Values]): string => {
    if (Array.isArray(value)) return value.map(languageName).join(', ');
    if (typeof value === 'boolean') return activity(value ? 'yes' : 'no');
    return key === 'keepMonths' ? t('months', { count: Number(value) }) : String(value);
  };
  const wrongName = missing === 'name' ? t('noName') : wrongFields(error).has('name') ? problem(error) : undefined;
  return (
    <div className="form">
      <TextField
        control={control('settings.name')}
        label={labels.name}
        wrong={wrongName}
        value={name}
        onChange={(next) => change({ name: next })}
      />
      <fieldset className="field">
        <legend>{labels.languages}</legend>
        <div className="flex flex-wrap gap-x-6">
          {offeredTo(saved.values.languages).map((code) => (
            <Checkbox
              key={code}
              control={control('settings.language', code)}
              label={languageName(code)}
              on={languages.includes(code)}
              onChange={(on) =>
                change({ languages: on ? [...languages, code] : languages.filter((other) => other !== code) })
              }
            />
          ))}
        </div>
      </fieldset>
      <div className="form-half">
        <SelectField
          control={control('settings.keep')}
          label={labels.keepMonths}
          help={keepMonths < draft.base.values.keepMonths ? t('shorter', { count: keepMonths }) : undefined}
          options={among(MONTHS, saved.values.keepMonths).map((value) => ({
            value,
            label: t('months', { count: Number(value) }),
          }))}
          value={String(keepMonths)}
          onChange={(next) => change({ keepMonths: Number(next) })}
        />
        <SelectField
          control={control('settings.tries')}
          label={labels.independentLimit}
          options={among(TRIES, saved.values.independentLimit).map((value) => ({ value, label: value }))}
          value={String(independentLimit)}
          onChange={(next) => change({ independentLimit: Number(next) })}
        />
      </div>
      {/* Drawn as a switch. A switch takes effect at once, and this waits for Save (component Choice). */}
      <Checkbox
        control={control('settings.publish')}
        label={labels.trainersPublishDirectly}
        note={t('publishNote')}
        on={trainersPublishDirectly}
        onChange={(on) => change({ trainersPublishDirectly: on })}
      />
      <ClashChoice name="settings.settle" draft={draft} label={(key) => labels[key]} words={words} onChoose={change} />
      <div role="alert" className="empty:hidden">
        {missing === 'languages' && <p>{t('oneLanguage')}</p>}
        {error !== undefined && !wrongName && <p>{problem(error)}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button control={control('settings.save')} label={t('save')} onClick={() => void run()} />
        {last && (
          <span className="small soft">
            {t('changedBy', { name: last.actor.name || activity('someone'), day: date(last.at) })}
          </span>
        )}
      </div>
      <div role="status" className="empty:hidden">
        {done && <p>{t('saved')}</p>}
      </div>
    </div>
  );
}
