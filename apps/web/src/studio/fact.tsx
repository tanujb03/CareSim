'use client';
import type { Condition, Rule } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, EyeIcon, LockIcon, PickOne, SelectField, Tag, TextField } from '@caresim/ui';
import { Fragment, type Ref, useState } from 'react';
import { useTranslations } from 'use-intl';
import { inOrder, useLanguageName } from '../centre/languages.ts';
import {
  addWay,
  canAddWay,
  canHideMore,
  canUse,
  dropWay,
  type Fact,
  listOf,
  othersOf,
  set,
  setEvent,
  setTrust,
  trustOf,
  waysOf,
  write,
} from './edits.ts';
import { EVENT_WORDS, OPENING } from './events.ts';
import { useNameOf, useStudio } from './frame.tsx';

/** One fact: what it is, what shows before it is out, what gives it away, and what opens it. */
type FactPanelProps = {
  fact: Fact;
  heading: Ref<HTMLHeadingElement>;
  onDrop: () => void;
  onOpen: () => void;
  onHide: () => void;
};
/** The whole of it stands just below. */
const firstSentence = (fact: string) => /^.*?(?<!\b(?:Mr|Mrs|Ms|Dr))[.!?।](?=\s)/su.exec(fact)?.[0] ?? fact;

export function FactPanel({ fact, heading, onDrop, onOpen, onHide }: FactPanelProps) {
  const t = useTranslations('studio.fact');
  const nameOf = useNameOf();
  const { content, change, lockedWhy: disabledWhy } = useStudio();
  const { id, character, visibility } = fact;
  const words = content.text.en?.facts?.[id];
  const isSecret = visibility === 'hidden';
  const at = (field: string) => ['text', 'en', 'facts', id, field];
  return (
    <div className="form">
      <h2 ref={heading} tabIndex={-1} className="heading wrap-anywhere">
        {firstSentence(words?.fact ?? t('unwritten'))}
      </h2>
      <TextField
        control={control('studio.fact.wording', id)}
        label={t('wording')}
        help={t('wordingNote')}
        rows={2}
        value={words?.fact ?? ''}
        disabledWhy={disabledWhy}
        onChange={(next) => change(write(at('fact'), next))}
      />
      {disabledWhy ? (
        <Tag icon={isSecret ? LockIcon : EyeIcon}>{t(isSecret ? 'secret' : 'open')}</Tag>
      ) : (
        <PickOne
          control={control('studio.fact.kind', id)}
          label={t('kind')}
          options={[
            { value: 'known', label: t('open'), note: t('openNote') },
            {
              ...{ value: 'hidden', label: t('secret'), note: t('secretNote') },
              disabledWhy: isSecret || canHideMore(content) ? undefined : t('most'),
            },
          ]}
          value={visibility}
          onChange={(next) => (next === 'hidden' ? onHide() : onOpen())}
        />
      )}
      {isSecret && (
        <>
          <TextField
            control={control('studio.fact.tell', id)}
            label={t('tell', { name: nameOf(character) })}
            help={t('tellNote')}
            rows={3}
            value={words?.tell ?? ''}
            disabledWhy={disabledWhy}
            onChange={(next) => change(write(at('tell'), next))}
          />
          <Gives fact={fact} />
          <Opens fact={fact} />
        </>
      )}
      {!disabledWhy && (
        <p>
          <Button control={control('studio.fact.drop', id)} kind="text" label={t('drop')} onClick={onDrop} />
        </p>
      )}
    </div>
  );
}

/** Hindi is typed in both scripts, so its words are asked for in both. */
const alsoTyped = (code: string) => (code === 'hi' ? ['hi', 'hi-Latn'] : [code]);

/**
 * For each language in which somebody could say it: the words that give it away, and those that count as guessing it.
 * The first list is broad, because one word can be too much. The second is narrow, or a secret opens too easily.
 */
function Gives({ fact: { id, character, guardTerms, namedBy = {} } }: { fact: Fact }) {
  const { content } = useStudio();
  const spoken = content.characters.find((one) => one.id === character)?.languages ?? ['en'];
  const languages = inOrder([...spoken.flatMap(alsoTyped), ...Object.keys(guardTerms), ...Object.keys(namedBy)]);
  return languages.map((code) => (
    <Fragment key={code}>
      <Terms id={id} list="guardTerms" code={code} terms={guardTerms[code] ?? []} />
      <Terms id={id} list="namedBy" code={code} terms={namedBy[code] ?? []} />
    </Fragment>
  ));
}

const LISTS = {
  guardTerms: { control: 'studio.fact.gives', label: 'gives', note: 'givesNote' },
  namedBy: { control: 'studio.fact.guesses', label: 'guesses', note: 'guessesNote' },
} as const;
type TermsProps = { id: string; list: keyof typeof LISTS; code: string; terms: readonly string[] };

function Terms({ id, list, code, terms }: TermsProps) {
  const t = useTranslations('studio.fact');
  const language = useLanguageName();
  const { change, lockedWhy } = useStudio();
  // A comma that has just been typed is not a word yet, and still has to stand there.
  const [typed, setTyped] = useState('');
  const all = terms.join(', ');
  const shown = listOf(typed).join(', ') === all ? typed : all;
  return (
    <TextField
      control={control(LISTS[list].control, `${id}.${code}`)}
      label={t(LISTS[list].label, { language: language(code) })}
      help={t(LISTS[list].note)}
      rows={2}
      lang={code}
      value={shown}
      wrong={terms.length > LIMITS.guardTerms ? t('givesMany') : undefined}
      disabledWhy={lockedWhy}
      onChange={(next) => {
        setTyped(next);
        const words = listOf(next);
        change(set(['facts', id, list, code], words.length > 0 ? words : undefined));
      }}
    />
  );
}

/** What opens it: something that the trainee says or does, and how much trust there must be. */
function Opens({ fact }: { fact: Fact }) {
  const t = useTranslations('studio.fact');
  const { content, change, lockedWhy } = useStudio();
  const [isAdding, setAdding] = useState(false);
  const ways = waysOf(content, fact.id);
  const options = useEventOptions();
  const isEmpty = ways.length === 0;
  return (
    <>
      {ways.map((rule) => (
        <Way key={rule.id} rule={rule} factId={fact.id} />
      ))}
      {isEmpty && lockedWhy && <p>{t('noWay')}</p>}
      {!lockedWhy &&
        (isEmpty || isAdding ? (
          <SelectField
            control={control('studio.fact.opens', `${fact.id}.new`)}
            label={t('opens')}
            disabledWhy={canAddWay(content) ? undefined : t('mostRules')}
            help={isEmpty ? t('noWay') : undefined}
            options={[{ value: '', label: t('choose') }, ...options()]}
            value=""
            onChange={(event) => {
              setAdding(false);
              if (event) change(addWay(event, fact.id));
            }}
          />
        ) : (
          <p>
            <Button
              control={control('studio.fact.addWay', fact.id)}
              kind="text"
              label={t('addWay')}
              disabledWhy={canAddWay(content) ? undefined : t('mostRules')}
              onClick={() => setAdding(true)}
            />
          </p>
        ))}
    </>
  );
}

function useEventOptions() {
  const t = useTranslations('studio');
  const { content } = useStudio();
  const { events, text } = content;
  const nameOf = (event: string) =>
    EVENT_WORDS.has(event) ? t(`events.${event}`) : (text.en?.events?.[event]?.name ?? event);
  const own = events.filter(({ id, own }) => own && !EVENT_WORDS.has(id)).map(({ id }) => id);
  /** "now": what is chosen already is always among them. */
  return (now?: string) =>
    [...new Set([...OPENING.filter((event) => canUse(content, event)), ...own, ...(now ? [now] : [])])].map(
      (value) => ({ value, label: nameOf(value) }),
    );
}

function Way({ rule, factId }: { rule: Rule; factId: string }) {
  const t = useTranslations('studio.fact');
  const { change, lockedWhy } = useStudio();
  const options = useEventOptions();
  const conditions = useConditions();
  const others = othersOf(rule, factId);
  const trust = trustOf(rule);
  return (
    <div className="card grid gap-3">
      <SelectField
        control={control('studio.fact.opens', rule.id)}
        label={t('opens')}
        options={options(rule.on)}
        value={rule.on}
        disabledWhy={lockedWhy}
        onChange={(event) => change(setEvent(rule.id, event, factId))}
      />
      <SelectField
        control={control('studio.fact.trust', rule.id)}
        label={t('trust')}
        options={Array.from({ length: LIMITS.varMax + 1 }, (_, n) => ({
          value: String(n),
          label: n === 0 ? t('trustAny') : t('trustOf', { n }),
        }))}
        value={String(trust)}
        disabledWhy={lockedWhy}
        onChange={(next) => change(setTrust(rule.id, Number(next)))}
      />
      {others.length > 0 && <p className="small soft">{t('alsoNeeds', { conditions: conditions(others) })}</p>}
      {!lockedWhy && (
        <p>
          <Button
            control={control('studio.fact.dropWay', rule.id)}
            kind="text"
            label={t('dropWay')}
            onClick={() => change(dropWay(rule.id, factId))}
          />
        </p>
      )}
    </div>
  );
}

/** What the map asks besides, in words. It is changed there and not here. */
function useConditions(): (all: Condition[]) => string {
  const t = useTranslations('studio.needs');
  const { en } = useStudio().content.text;
  const plain = (id: string) => id.replaceAll('_', ' ');
  const inWords = (one: Condition): string => {
    if ('stage' in one) return t('stage', { name: en?.stages?.[one.stage]?.name ?? plain(one.stage) });
    if ('has' in one) return t('has', { name: en?.facts?.[one.has]?.fact ?? plain(one.has) });
    if ('lacks' in one) return t('lacks', { name: en?.facts?.[one.lacks]?.fact ?? plain(one.lacks) });
    if ('atLeast' in one) return t('atLeast', { name: plain(one.var), n: one.atLeast });
    if ('atMost' in one) return t('atMost', { name: plain(one.var), n: one.atMost });
    return t('other');
  };
  return (all) => all.map(inWords).join(', ');
}
