'use client';
import { control } from '@caresim/copilot';
import { Button, Checkbox, EntryDoor, TextField } from '@caresim/ui';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../../../api/action.ts';
import { CallFailed } from '../../../api/call.ts';
import { codeOf, useSend } from '../../../api/data.ts';
import { useEnter } from '../../../door/enter.ts';
import { toFirstWrong, wrongFields } from '../../../door/form.ts';
import { isEmail, tidyLogin } from '../../../door/login.ts';
import { SecretField } from '../../../door/secret-field.tsx';
import { useProblem } from '../../../language/problems.ts';
import { homeOf } from '../../../shell/roles.ts';

const MINUTE = 60_000;

/** The screens SignIn and SignInHelp. */
export default function Page() {
  const t = useTranslations('door');
  const send = useSend();
  const { enter, opening } = useEnter();
  const general = useTranslations('errors');
  const why = useWhy();
  const form = useRef<HTMLFormElement>(null);
  const [login, setLogin] = useState('');
  const [secret, setSecret] = useState('');
  const [sharedPhone, setShared] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [tried, setTried] = useState(false);
  const staff = isEmail(login);

  const { run, busy, error } = useAction(async () => {
    try {
      const me = await send('auth.signIn', { body: { login: tidyLogin(login), secret, sharedPhone } });
      enter(me, homeOf(me), true);
    } catch (problem) {
      if (codeOf(problem) === 'BAD_CREDENTIALS') setSecret('');
      throw problem;
    }
  });
  useEffect(() => {
    if (error) toFirstWrong(form.current);
  }, [error]);

  const field = (name: string) => () => form.current?.querySelector<HTMLElement>(`[data-control="${name}"]`);
  const [idBox, secretBox] = [field('signIn.id'), field('signIn.secret')];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (login.trim() && secret) void run();
    else (login.trim() ? secretBox : idBox)()?.focus();
  };
  // Not an ID at all, such as one without its dash.
  const badId = wrongFields(error).has('login') || (tried && !login.trim());
  const refused = ['BAD_CREDENTIALS', 'SIGN_IN_LOCKED'].includes(codeOf(error) ?? '');
  const noSecret = tried && !secret && error === undefined && !busy;
  const elsewhere = error !== undefined && !refused && !badId;
  // Wrong or locked: it says what to do about a forgotten PIN by itself, and the door makes room.
  const help = forgot || refused;
  return (
    <div className="flex min-h-dvh flex-col">
      <div className={help ? 'h-[18dvh] overflow-hidden' : 'h-[35dvh] overflow-hidden'}>
        <EntryDoor opening={opening} />
      </div>
      <div className="threshold px-4 pt-6 pb-6">
        <form ref={form} className="grid max-w-[var(--width-text)] gap-4" onSubmit={submit} aria-busy={busy} noValidate>
          <h1 className="title">{t('title')}</h1>
          <TextField
            control={control('signIn.id')}
            label={t('id')}
            help={help ? undefined : t('idHelp')}
            autoComplete={sharedPhone ? 'off' : 'username'}
            wrong={badId ? general('VALIDATION_FAILED') : undefined}
            value={login}
            onChange={setLogin}
          />
          <SecretField
            name="signIn.secret"
            forget={sharedPhone}
            password={staff}
            label={t(staff ? 'password' : 'pin')}
            wrong={refused ? why(error, staff) : noSecret && !badId ? general('VALIDATION_FAILED') : undefined}
            value={secret}
            onChange={setSecret}
          />
          <Checkbox
            control={control('signIn.shared')}
            label={t('shared')}
            note={t('sharedNote')}
            on={sharedPhone}
            onChange={setShared}
          />
          <div role="alert" className="empty:hidden">
            {elsewhere && <p className="body">{why(error, staff)}</p>}
          </div>
          <Button control={control('signIn.open')} type="submit" label={t('open')} className="w-full" />
          {help ? (
            <Forgotten focus={forgot} staff={staff} />
          ) : (
            <div className="flex flex-wrap justify-between gap-3">
              <Button control={control('signIn.firstTime')} kind="text" label={t('firstTime')} href="/activate" />
              <Button
                control={control('signIn.forgot')}
                kind="text"
                label={t(staff ? 'forgotPassword' : 'forgot')}
                onClick={() => setForgot(true)}
              />
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

/** Never says which of the two was wrong. */
function useWhy(): (error: unknown, staff: boolean) => string {
  const t = useTranslations('door');
  const problem = useProblem();
  return (error, staff) => {
    if (!(error instanceof CallFailed)) return problem(error);
    const { code, details, opensAt } = error;
    const left: unknown = details && Reflect.get(details, 'triesLeft');
    if (code === 'BAD_CREDENTIALS' && typeof left === 'number')
      return t(staff ? 'wrongPassword' : 'wrongPin', { left });
    if (code === 'SIGN_IN_LOCKED')
      return opensAt
        ? t(staff ? 'lockedStaff' : 'locked', {
            minutes: Math.max(1, Math.ceil((opensAt.getTime() - Date.now()) / MINUTE)),
          })
        : t('closed');
    return problem(error);
  };
}

/** A trainer may give trainees a new code, and a manager everybody (SDD 17.2). */
function Forgotten({ focus, staff }: { focus: boolean; staff: boolean }) {
  const t = useTranslations('door');
  const note = useRef<HTMLDivElement>(null);
  // The link that was pressed is gone, so the words take its place for the keyboard and the screen reader.
  useEffect(() => {
    if (focus) note.current?.focus();
  }, [focus]);
  return (
    <div ref={note} tabIndex={-1} className="card">
      <h2 className="heading">{t(staff ? 'forgotTitlePassword' : 'forgotTitle')}</h2>
      <p className="body">{t(staff ? 'forgotBodyPassword' : 'forgotBody')}</p>
    </div>
  );
}
