'use client';
import type { Settings } from '@caresim/contracts';
import { type ControlName, control } from '@caresim/copilot';
import { OWN_NAMES, READY_LANGUAGES } from '@caresim/lang';
import {
  Button,
  GaugeIcon,
  LanguagesIcon,
  PersonStandingIcon,
  PickOne,
  SendIcon,
  SunMoonIcon,
  Switch,
  Volume2Icon,
} from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type ComponentType, type ReactNode, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../../../api/action.ts';
import { ME, useMe, useSend } from '../../../api/data.ts';
import { useSettings } from '../../../api/settings.ts';
import { useSignOut } from '../../../api/sign-out.ts';
import { LanguageChoice } from '../../../language/choice.tsx';
import { useProblem } from '../../../language/problems.ts';
import { isTrainee } from '../../../shell/roles.ts';

const THEMES = { auto: 'themeAuto', day: 'themeDay', evening: 'themeEvening' } as const;
const ROOMS = { auto: 'roomAuto', high: 'roomHigh', medium: 'roomMedium', low: 'roomLow' } as const;
type Word = (typeof THEMES)[keyof typeof THEMES] | (typeof ROOMS)[keyof typeof ROOMS];

/** The screen Me. "My records and choices" comes with S6-03. */
export default function Page() {
  const t = useTranslations('me');
  const me = useMe();
  const problem = useProblem();
  const { settings, change, error } = useSettings();
  const signOut = useSignOut();
  const wrong = signOut.error ?? error;
  const language = READY_LANGUAGES.find((one) => one === settings.language) ?? 'en';
  const options = (names: Readonly<Record<string, Word>>) =>
    Object.entries(names).map(([value, word]) => ({ value, label: t(word) }));
  return (
    <div className="grid content-start gap-4">
      <h1 className="title">{me.name}</h1>
      <p className="body soft">{me.active?.centre}</p>
      {me.memberships.length > 1 && <Centres />}
      <ul className="list">
        {READY_LANGUAGES.length > 1 && (
          <Opens name="me.openLanguage" icon={LanguagesIcon} label={t('language')} value={OWN_NAMES[language]}>
            <LanguageChoice name="me.language" value={language} onChange={(next) => change({ language: next })} />
          </Opens>
        )}
        <Opens name="me.openTheme" icon={SunMoonIcon} label={t('theme')} value={t(THEMES[settings.theme])}>
          <PickOne
            control={control('me.theme')}
            label={t('theme')}
            options={options(THEMES)}
            value={settings.theme}
            onChange={(theme) => change({ theme: theme as Settings['theme'] })}
          />
        </Opens>
        <li>
          <Volume2Icon />
          <Switch
            control={control('me.sound')}
            label={t('sound')}
            on={settings.sound}
            onChange={(sound) => change({ sound })}
          />
        </li>
        <li>
          <PersonStandingIcon />
          <Switch
            control={control('me.motion')}
            label={t('motion')}
            on={settings.motion === 'reduced'}
            onChange={(less) => change({ motion: less ? 'reduced' : 'full' })}
          />
        </li>
        <Opens name="me.openRoom" icon={GaugeIcon} label={t('room')} value={t(ROOMS[settings.sceneLevel])}>
          <PickOne
            control={control('me.room')}
            label={t('room')}
            options={options(ROOMS)}
            value={settings.sceneLevel}
            onChange={(level) => change({ sceneLevel: level as Settings['sceneLevel'] })}
          />
        </Opens>
        <li>
          <SendIcon />
          <Switch
            control={control('me.autoSend')}
            label={t('autoSend')}
            on={settings.autoSend}
            onChange={(autoSend) => change({ autoSend })}
          />
        </li>
      </ul>
      <div role="alert" className="empty:hidden">
        {wrong !== undefined && <p className="body">{problem(wrong)}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          control={control('me.security')}
          kind="paper"
          label={t(isTrainee(me) ? 'changePin' : 'changePassword')}
          href="/me/security"
        />
        <Button
          control={control('me.signOut')}
          kind="paper"
          label={t(me.sharedPhone ? 'nextPerson' : 'signOut')}
          onClick={() => void signOut.run()}
        />
      </div>
    </div>
  );
}

type OpensProps = { name: ControlName; icon: ComponentType; label: string; value: string; children: ReactNode };

/** A row that says what is chosen. Pressed, it shows the choices below itself. */
function Opens({ name, icon: Icon, label, value, children }: OpensProps) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex-wrap">
      <Icon />
      <span className="flex-1">{label}</span>
      <Button
        control={control(name)}
        kind="text"
        label={`${label}: ${value}`}
        shown={value}
        expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && <div className="w-full">{children}</div>}
    </li>
  );
}

/** For somebody who works or learns in several centres. */
function Centres() {
  const t = useTranslations('me');
  const { memberships, active } = useMe();
  const data = useQueryClient();
  const send = useSend();
  const problem = useProblem();
  const { run, error } = useAction(async (membershipId: string) => {
    const me = await send('me.switch', { body: { membershipId } });
    // An answer still on its way would bring the other centre back.
    await data.cancelQueries({ queryKey: ME.queryKey });
    data.setQueryData(ME.queryKey, me);
  });
  return (
    <div>
      <PickOne
        control={control('me.centre')}
        label={t('centre')}
        options={memberships.map(({ id, centre }) => ({ value: id, label: centre }))}
        value={active?.id ?? ''}
        onChange={(id) => void run(id)}
      />
      <div role="alert" className="empty:hidden">
        {error !== undefined && <p className="body">{problem(error)}</p>}
      </div>
    </div>
  );
}
