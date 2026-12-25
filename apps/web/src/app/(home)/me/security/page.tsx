'use client';
import { control } from '@caresim/copilot';
import { Button, LaptopIcon, SmartphoneIcon } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../../../../api/action.ts';
import { codeOf, devices, useMe, useSend } from '../../../../api/data.ts';
import { toFirstWrong, wrongFields } from '../../../../door/form.ts';
import { SecretField } from '../../../../door/secret-field.tsx';
import { useAgo } from '../../../../language/ago.ts';
import { useProblem } from '../../../../language/problems.ts';
import { Gate } from '../../../../shell/gate.tsx';
import { PageHead } from '../../../../shell/page-head.tsx';
import { isTrainee } from '../../../../shell/roles.ts';

/** The screen MeSecurity. */
export default function Page() {
  const t = useTranslations('security');
  const password = !isTrainee(useMe());
  return (
    <div className="grid content-start gap-4">
      <PageHead back="security.back" backLabel={t('back')} href="/me" title={t(password ? 'titlePassword' : 'title')} />
      <ChangeSecret password={password} />
      <h2 className="heading">{t('devices')}</h2>
      <Devices />
    </div>
  );
}

function ChangeSecret({ password }: { password: boolean }) {
  const t = useTranslations('security');
  const me = useTranslations('me');
  const activate = useTranslations('activate');
  const who = useMe();
  const { sharedPhone } = who;
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState(false);
  const { run, busy, error } = useAction(async () => {
    setDone(false);
    await send('me.changeSecret', { body: { current, next } });
    setCurrent('');
    setNext('');
    setDone(true);
    await data.invalidateQueries({ queryKey: devices(who).queryKey });
  });
  const fields = wrongFields(error);
  const wrongNow =
    codeOf(error) === 'BAD_CREDENTIALS'
      ? t(password ? 'wrongPassword' : 'wrongPin')
      : fields.has('current')
        ? problem(error)
        : undefined;
  const wrongNext =
    fields.get('next') === 'too_easy' ? activate('easy') : fields.has('next') ? problem(error) : undefined;
  useEffect(() => {
    if (error) toFirstWrong(form.current);
  }, [error]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run();
  };
  return (
    <form ref={form} className="grid justify-items-start gap-4" onSubmit={submit} aria-busy={busy} noValidate>
      <SecretField
        name="security.current"
        password={password}
        forget={sharedPhone}
        label={t(password ? 'passwordNow' : 'pinNow')}
        wrong={wrongNow}
        value={current}
        onChange={setCurrent}
      />
      <SecretField
        name="security.next"
        password={password}
        forget={sharedPhone}
        label={t(password ? 'newPassword' : 'newPin')}
        help={password ? activate('newPasswordHelp') : undefined}
        wrong={wrongNext}
        value={next}
        onChange={setNext}
        isNew
      />
      <div role="alert" className="empty:hidden">
        {error !== undefined && !wrongNow && !wrongNext && <p>{problem(error)}</p>}
      </div>
      <div role="status" className="empty:hidden">
        {done && <p className="body">{t(password ? 'changedPassword' : 'changed')}</p>}
      </div>
      <Button
        control={control('security.change')}
        type="submit"
        label={me(password ? 'changePassword' : 'changePin')}
      />
    </form>
  );
}

const isPhone = (device: string) => /Android|iPhone|iPad/.test(device);

function Devices() {
  const t = useTranslations('security');
  const ago = useAgo();
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const mine = devices(useMe());
  const query = useQuery(mine);
  const { run, error } = useAction(async (id: string) => {
    await send('me.endSession', { params: { id } });
    await data.invalidateQueries({ queryKey: mine.queryKey });
  });
  return (
    <Gate query={query}>
      {({ items }) => (
        <>
          <ul className="list">
            {[...items]
              .sort((a, b) => Number(b.current) - Number(a.current))
              .map(({ id, device, lastSeen, current }) => (
                <li key={id}>
                  {isPhone(device) ? <SmartphoneIcon /> : <LaptopIcon />}
                  <span className="flex-1">
                    {current ? t(isPhone(device) ? 'thisPhone' : 'thisLaptop') : device}
                    <span className="small soft block">{current ? t('now') : ago(lastSeen, query.dataUpdatedAt)}</span>
                  </span>
                  {!current && (
                    <Button
                      control={control('security.endDevice', id)}
                      kind="text"
                      label={`${t('signOut')}: ${device}`}
                      shown={t('signOut')}
                      onClick={() => void run(id)}
                    />
                  )}
                </li>
              ))}
          </ul>
          <div role="alert" className="empty:hidden">
            {error !== undefined && <p className="body">{problem(error)}</p>}
          </div>
        </>
      )}
    </Gate>
  );
}
