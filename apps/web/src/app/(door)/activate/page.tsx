'use client';
import { control } from '@caresim/copilot';
import { ArrowLeftIcon, Button, Checkbox, TextField } from '@caresim/ui';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../../../api/action.ts';
import { codeOf, useSend } from '../../../api/data.ts';
import { useEnter } from '../../../door/enter.ts';
import { toFirstWrong, wrongFields } from '../../../door/form.ts';
import { isEmail, tidyLogin } from '../../../door/login.ts';
import { SecretField } from '../../../door/secret-field.tsx';
import { useProblem } from '../../../language/problems.ts';
import { FootBar } from '../../../shell/foot-bar.tsx';
import { firstOf } from '../../../shell/roles.ts';

/** The screen Activate: an ID and a code from the centre, once. */
export default function Page() {
  const t = useTranslations('activate');
  const door = useTranslations('door');
  const general = useTranslations('errors');
  const problem = useProblem();
  const send = useSend();
  const { enter } = useEnter();
  const form = useRef<HTMLFormElement>(null);
  const [login, setLogin] = useState('');
  const [code, setCode] = useState('');
  const [newSecret, setSecret] = useState('');
  const [adult, setAdult] = useState(false);
  const [sharedPhone, setShared] = useState(false);
  const [missing, setMissing] = useState(false);
  const staff = isEmail(login);

  const { run, busy, error, clear } = useAction(async () => {
    const body = { login: tidyLogin(login), code, newSecret, adultConfirmed: true as const, sharedPhone };
    const me = await send('auth.activate', { body });
    enter(me, firstOf(me), false);
  });
  const fields = wrongFields(error);
  // The first that is missing, and only that one, so that the sentence stands there once.
  const empty = !missing
    ? undefined
    : !login.trim()
      ? 'login'
      : !code.trim()
        ? 'code'
        : !newSecret
          ? 'newSecret'
          : !adult
            ? 'adult'
            : undefined;
  const wrong = {
    login: fields.has('login') || empty === 'login' ? general('VALIDATION_FAILED') : undefined,
    code:
      codeOf(error) === 'CODE_INVALID' || fields.has('code')
        ? t(staff ? 'badCodeStaff' : 'badCode')
        : empty === 'code'
          ? general('VALIDATION_FAILED')
          : undefined,
    newSecret:
      fields.get('newSecret') === 'too_easy'
        ? t('easy')
        : fields.has('newSecret') || empty === 'newSecret'
          ? general('VALIDATION_FAILED')
          : undefined,
  };
  const elsewhere = error !== undefined && !Object.values(wrong).some(Boolean);
  useEffect(() => {
    if (error || empty) toFirstWrong(form.current);
  }, [error, empty]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const ready = Boolean(login.trim() && code.trim() && newSecret && adult);
    // Again even if the same is still missing, so that the focus goes back there.
    if (!ready && missing) toFirstWrong(form.current);
    setMissing(!ready);
    if (ready) void run();
  };
  return (
    <form ref={form} className="flex min-h-dvh flex-col" onSubmit={submit} aria-busy={busy} noValidate>
      <div className="grid w-full max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-6 pb-6">
        <div>
          <Button
            control={control('activate.back')}
            kind="paper"
            icon={ArrowLeftIcon}
            iconOnly
            label={t('back')}
            href="/sign-in"
          />
        </div>
        <h1 className="title">{t(staff ? 'titlePassword' : 'title')}</h1>
        <TextField
          control={control('activate.id')}
          label={door('id')}
          wrong={wrong.login}
          autoComplete={sharedPhone ? 'off' : 'username'}
          value={login}
          onChange={(next) => {
            // What was wrong with the old one says nothing about the new one.
            clear();
            setLogin(next);
          }}
        />
        <TextField
          control={control('activate.code')}
          label={t(staff ? 'codeStaff' : 'code')}
          help={t('codeHelp')}
          wrong={wrong.code}
          autoComplete={sharedPhone ? 'off' : 'one-time-code'}
          value={code}
          onChange={setCode}
        />
        <SecretField
          name="activate.secret"
          forget={sharedPhone}
          password={staff}
          label={t(staff ? 'newPassword' : 'newPin')}
          spoken={t('newPinSpoken')}
          help={t(staff ? 'newPasswordHelp' : 'newPinHelp')}
          wrong={wrong.newSecret}
          value={newSecret}
          onChange={setSecret}
          isNew
        />
        <div>
          <p className="body">{t('already')}</p>
          <p className="small soft">{t('alreadyNote')}</p>
        </div>
        <Checkbox
          control={control('activate.adult')}
          label={t('adult')}
          on={adult}
          onChange={setAdult}
          wrong={empty === 'adult'}
        />
        <Checkbox
          control={control('activate.shared')}
          label={door('shared')}
          note={door('sharedNote')}
          on={sharedPhone}
          onChange={setShared}
        />
      </div>
      <FootBar problem={empty === 'adult' ? general('VALIDATION_FAILED') : elsewhere ? problem(error) : undefined}>
        <Button
          control={control('activate.save')}
          kind="chalk"
          type="submit"
          label={t(staff ? 'savePassword' : 'save')}
          className="w-full"
        />
      </FootBar>
    </form>
  );
}
