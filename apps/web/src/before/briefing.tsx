'use client';
import { control } from '@caresim/copilot';
import {
  ArrowLeftIcon,
  Button,
  DemoLabel,
  LanguagesIcon,
  LightbulbIcon,
  PickOne,
  TextField,
  UserRoundCheckIcon,
} from '@caresim/ui';
import { useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { codeOf } from '../api/data.ts';
import { useLanguageName } from '../centre/languages.ts';
import { WithoutAi } from '../guest/without-ai.tsx';
import { useProblem } from '../language/problems.ts';
import { FootBar } from '../shell/foot-bar.tsx';
import { type Asked, useStart } from '../visit/start.ts';

/** As API 4.5 gives it. */
const CODE_LENGTH = 6;
type BriefingProps = {
  back: string;
  people: readonly { name: string; age: number }[];
  /** Who he is and what one is here for. */
  briefing: string;
  contentNote: string | undefined;
  practise: readonly string[];
  languages: readonly string[];
  /** The language of the app: the first choice, if the visit can be done in it. */
  own: string;
  hints: string;
  /** Who can read it afterwards. Nobody may train the class just now: then there is nobody to name. */
  readers: string | undefined;
  /** What will be recorded, a sentence each. Always read before the start. */
  recorded: readonly string[];
  /** What is started. */
  what: Pick<Asked, 'kind' | 'assignmentId' | 'scenarioId'>;
  needsCode?: boolean;
  /** Nobody can go in, and why. */
  closed?: string | undefined;
};

/** Before one goes in: who he is, what one is here for, who can read it, and what is recorded (screen "Briefing"). */
export function Briefing(props: BriefingProps) {
  const { back, people, briefing, contentNote, practise, languages, own, hints, readers, recorded, what } = props;
  const { needsCode = false, closed } = props;
  const t = useTranslations('briefing');
  const format = useFormatter();
  const nameOf = useLanguageName();
  const problem = useProblem();
  const [language, setLanguage] = useState(languages.find((one) => one === own) ?? languages[0] ?? 'en');
  const [isChoosing, setChoosing] = useState(false);
  const [classCode, setCode] = useState('');
  const { run, busy, error } = useStart();
  const name = people[0]?.name ?? '';
  // It may be closed while this page is open.
  const why = (failed: unknown) => (codeOf(failed) === 'ASSIGNMENT_CLOSED' ? t('closed') : problem(failed));
  const start = () => run({ ...what, language: language as Asked['language'], ...(needsCode ? { classCode } : {}) });
  return (
    <>
      <div className="grid max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-6 pb-6">
        <div>
          <Button
            control={control('briefing.back')}
            kind="paper"
            icon={ArrowLeftIcon}
            iconOnly
            label={t('back')}
            href={back}
          />
        </div>
        <article className="paper grid gap-3 wrap-anywhere p-6">
          <h1 className="title">{format.list(people.map((one) => t('person', one)))}</h1>
          <p>{briefing}</p>
          {practise.length > 0 && (
            <div className="border-t border-current/20 pt-3">
              <h2 className="label">{t('today')}</h2>
              <ul className="list-disc ps-6">
                {practise.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
            </div>
          )}
        </article>
        <ul className="list">
          <li>
            <LanguagesIcon />
            <span className="flex-1">{t('speaks', { name, language: nameOf(language) })}</span>
            {languages.length > 1 && closed === undefined && (
              <Button
                control={control('briefing.change')}
                kind="text"
                label={t('change')}
                expanded={isChoosing}
                onClick={() => setChoosing(!isChoosing)}
              />
            )}
          </li>
          {isChoosing && (
            <li>
              <PickOne
                control={control('briefing.language')}
                label={t('which')}
                options={languages.map((one) => ({ value: one, label: nameOf(one) }))}
                value={language}
                onChange={setLanguage}
              />
            </li>
          )}
          <li>
            <LightbulbIcon />
            <span className="flex-1">{hints}</span>
          </li>
          {readers !== undefined && (
            <li>
              <UserRoundCheckIcon />
              <span className="flex-1">{readers}</span>
            </li>
          )}
        </ul>
        <section className="grid gap-2">
          <h2 className="label">{t('recorded')}</h2>
          <ul className="list-disc ps-6">
            {recorded.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </section>
        {needsCode && (
          <TextField
            autoComplete="off"
            digits={CODE_LENGTH}
            control={control('briefing.code')}
            label={t('code')}
            help={t('codeHelp')}
            value={classCode}
            onChange={setCode}
          />
        )}
        {contentNote && <p className="small soft">{contentNote}</p>}
        <DemoLabel />
      </div>
      <FootBar problem={closed ?? (error === undefined ? undefined : why(error))}>
        {closed === undefined && codeOf(error) === 'DEMO_LIMIT' && <WithoutAi kind="chalk" />}
        {closed === undefined && codeOf(error) !== 'DEMO_LIMIT' && (
          <Button
            control={control('briefing.goIn')}
            label={t('goIn')}
            kind="chalk"
            className="w-full"
            onClick={() => busy || void start()}
          />
        )}
      </FootBar>
    </>
  );
}
