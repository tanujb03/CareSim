'use client';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { OWN_NAMES } from '@caresim/lang';
import {
  CheckIcon,
  type Column,
  MinusIcon,
  SelectField,
  Table,
  Tag,
  TextField,
  TriangleAlertIcon,
  useControl,
} from '@caresim/ui';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { inOrder, useLanguageName } from '../centre/languages.ts';
import { useAt, useGoTo } from './at.ts';
import { set, write } from './edits.ts';
import { groupAt } from './findings.ts';
import { useStudio } from './frame.tsx';
import { GROUPS, type Group, isMissing, type Line, languagesOf, linesOf, wordsAt } from './lines.ts';
import { useLineName } from './names.ts';

const ownName = (code: string) => Object.entries(OWN_NAMES).find(([known]) => known === code)?.[1] ?? code;
const idOf = ({ path }: Line) => path.join('.');

/** The screen StudioWords: the same line in every language side by side, and beside them the one that is written. */
export default function Words() {
  const t = useTranslations('studio.lines');
  const { content } = useStudio();
  const nameOf = useLineName();
  const named = useLanguageName();
  // A finding of the checker leads to one line in one language, such as "text.mr.stages.open.fallback".
  const [, code = '', ...path] = useAt().split('.');
  const from = groupAt(content, path.join('.'));
  const [group, setGroup] = useState<Group>(from ?? 'prepared');
  const [chosen, setChosen] = useState(from && { line: path.join('.'), language: code });
  useGoTo(from && `studio.words.line.${code}.${path.join('.')}`);
  const beside = useRef<HTMLHeadingElement>(null);
  const languages = inOrder(languagesOf(content));
  const lines = linesOf(content, group);
  const first = (line: Line) => languages.find((one) => isMissing(content, one, line)) ?? 'en';
  const at = lines.find((line) => idOf(line) === chosen?.line) ?? lines[0];
  const language = at && (chosen?.line === idOf(at) ? chosen.language : first(at));
  const open = (line: Line, code = first(line)) => {
    setChosen({ line: idOf(line), language: code });
    requestAnimationFrame(() => beside.current?.focus());
  };
  const columns: Column<Line>[] = [
    { id: 'line', title: t(group === 'prepared' ? 'moment' : 'line'), cell: nameOf },
    ...languages.map((code) => ({
      id: code,
      title: ownName(code),
      cell: (line: Line) => (
        <Cell
          line={line}
          code={code}
          name={nameOf(line)}
          isOn={at === line && code === language}
          onOpen={() => open(line, code)}
        />
      ),
    })),
  ];
  return (
    // Some lines are said only once a secret is out, so the Copilot reads none of them (INV-01).
    <div className="cols-side" data-private>
      <div className="grid gap-4">
        <SelectField
          control={control('studio.words.which')}
          label={t('which')}
          options={GROUPS.map((one) => ({ value: one, label: t(one) }))}
          value={group}
          onChange={(next) => setGroup(GROUPS.find((one) => one === next) ?? 'prepared')}
        />
        {lines.length === 0 ? (
          <p>{t('none')}</p>
        ) : (
          <Table
            label={t(group)}
            columns={columns}
            rows={lines}
            rowId={idOf}
            rowName={nameOf}
            control={control('studio.words.row')}
            chosen={at && idOf(at)}
            onChoose={(line) => setChosen({ line: idOf(line), language: first(line) })}
            onOpen={(line) => open(line)}
          />
        )}
      </div>
      <aside className="form">
        {at && language && (
          <>
            <h2 ref={beside} tabIndex={-1} className="heading wrap-anywhere">
              {t('heading', { line: nameOf(at), language: named(language) })}
            </h2>
            <Writing key={`${language}.${idOf(at)}`} line={at} code={language} name={nameOf(at)} />
          </>
        )}
        <Approved languages={languages} />
      </aside>
    </div>
  );
}

type CellProps = { line: Line; code: string; name: string; isOn: boolean; onOpen: () => void };

function Cell({ line, code, name, isOn, onOpen }: CellProps) {
  const t = useTranslations('studio.lines');
  const language = useLanguageName();
  const { content } = useStudio();
  const words = wordsAt(content, code, line);
  const isGone = isMissing(content, code, line);
  const label = t('edit', { line: name, language: language(code), words: words || (isGone ? t('missing') : '') });
  const marks = useControl(control('studio.words.cell', `${code}.${idOf(line)}`), { label, kind: 'button' });
  return (
    <button {...marks} type="button" className="line-cell" aria-label={label} aria-pressed={isOn} onClick={onOpen}>
      {isGone ? (
        <Tag icon={TriangleAlertIcon} tone="safety">
          {t('missing')}
        </Tag>
      ) : (
        words.split('\n').map((one, at) => (
          <span key={at} lang={code}>
            {one}
          </span>
        ))
      )}
    </button>
  );
}

function Writing({ line, code, name }: { line: Line; code: string; name: string }) {
  const t = useTranslations('studio.lines');
  const { content, change, lockedWhy } = useStudio();
  const now = wordsAt(content, code, line);
  // An empty line that has just been begun is no words yet, and still has to stand there.
  const [typed, setTyped] = useState(now);
  const split = (value: string) =>
    value
      .split('\n')
      .map((one) => one.trim())
      .filter(Boolean);
  const shown = line.isMany && split(typed).join('\n') === now ? typed : now;
  const path = ['text', code, ...line.path];
  return (
    <TextField
      control={control('studio.words.line', `${code}.${idOf(line)}`)}
      label={line.isMany ? t('preparedOne') : name}
      help={line.isMany ? `${t('preparedHelp')}. ${t('many')}` : undefined}
      rows={line.isMany ? LIMITS.fallbackLines + 1 : 3}
      lang={code}
      value={shown}
      wrong={line.isMany && split(shown).length > LIMITS.fallbackLines ? t('tooMany') : undefined}
      disabledWhy={lockedWhy}
      onChange={(next) => {
        setTyped(next);
        if (!line.isMany) return change(write(path, next));
        const lines = split(next);
        change(set(path, lines.length > 0 ? lines : undefined));
      }}
    />
  );
}

/** A language stays off until every line exists and a reviewer has approved it. */
function Approved({ languages }: { languages: string[] }) {
  const t = useTranslations('studio.lines');
  const language = useLanguageName();
  const { version } = useStudio();
  const isApproved = (code: string) => version.languages.some((one) => one.language === code && one.approved);
  return (
    <section>
      <h2 className="heading">{t('approved')}</h2>
      <ul className="list">
        {languages.map((code) => {
          return (
            <li key={code}>
              <span className="flex-1">{language(code)}</span>
              <Tag icon={isApproved(code) ? CheckIcon : MinusIcon} tone={isApproved(code) ? 'plain' : 'soft'}>
                {t(isApproved(code) ? 'yes' : 'notYet')}
              </Tag>
            </li>
          );
        })}
      </ul>
      {!languages.every(isApproved) && <p className="small soft">{t('off')}</p>}
    </section>
  );
}
