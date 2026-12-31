'use client';
import type { ScenarioContent } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, Checkbox, EyeIcon, LockIcon, SelectField, Tag, TextField } from '@caresim/ui';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { inOrder, offeredTo, useLanguageName } from '../centre/languages.ts';
import { useAt, useGoTo } from './at.ts';
import {
  addFact,
  addPerson,
  type Character,
  canAddPerson,
  dropFact,
  type Fact,
  freeId,
  set,
  setSecret,
  undo,
  write,
} from './edits.ts';
import { FactPanel } from './fact.tsx';
import { useNameOf, useStudio } from './frame.tsx';

const STYLES = ['short_and_slow', 'clear_and_quick', 'quick_and_tired', 'brisk_and_dry'] as const;
const FIGURES = ['joshi', 'meera', 'mother', 'fernandes'] as const;
const OLDEST = 120;

const undoButton = () => document.querySelector<HTMLElement>('[data-control="studio.fact.undo"]');

/** The fields of a fact that a finding can mean, the best one first. */
function fieldsOf(id: string | undefined, field: string | undefined, language: string | undefined): string[] {
  if (id === undefined) return [];
  if (field === 'opens') return [`studio.fact.opens.${id}.new`, `studio.fact.addWay.${id}`, `studio.fact.row.${id}`];
  if (field === 'guardTerms') return [`studio.fact.gives.${id}.${language}`];
  return [`studio.fact.${field === 'tell' ? 'tell' : 'wording'}.${id}`];
}

/** The screen StudioPeople: who is in it, what they know, and beside it one fact. */
export default function People() {
  const t = useTranslations('studio');
  const { content, change, lockedWhy } = useStudio();
  const { characters, facts } = content;
  // A finding of the checker leads to one place, such as "facts.why.tell" or "characters.joshi.persona".
  const [part, wanted, field, language] = useAt().split('.');
  const [chosen, setChosen] = useState(
    () => (part === 'facts' ? wanted : undefined) ?? facts.find(({ visibility }) => visibility === 'hidden')?.id,
  );
  const placeOf = characters.findIndex(({ id }) => id === wanted) + 1;
  useGoTo(...(part === 'characters' ? [`studio.person.${field}.${placeOf}`] : fieldsOf(wanted, field, language)));
  const beside = useRef<HTMLHeadingElement>(null);
  const choose = (id: string) => {
    setChosen(id);
    // On a phone the fact stands below the list, so it comes into view.
    requestAnimationFrame(() => beside.current?.focus());
  };
  const [gone, setGone] = useState<{ before: ScenarioContent; after: ScenarioContent; id: string }>();
  const drop = (id: string) => {
    change((before) => {
      const after = dropFact(id)(before);
      setGone({ before, after, id });
      return after;
    });
    requestAnimationFrame(() => undoButton()?.focus());
  };
  /** What opening a secret took away: the ways in which it came out. Whoever changes their mind gets them back. */
  const opened = useRef(new Map<string, { before: ScenarioContent; after: ScenarioContent }>());
  const open = (id: string) =>
    change((before) => {
      const after = setSecret(id, false)(before);
      opened.current.set(id, { before, after });
      return after;
    });
  const hide = (id: string) => {
    const last = opened.current.get(id);
    change(last ? undo(last.before, last.after) : setSecret(id, true));
  };
  const fact = facts.find(({ id }) => id === chosen);
  return (
    <div className="cols-side">
      <div className="grid gap-6">
        {characters.length === 0 && <p>{t('person.none')}</p>}
        {characters.map((person, at) => (
          <Person
            key={person.id}
            person={person}
            place={String(at + 1)}
            facts={facts.filter(({ character }) => character === person.id || (character === undefined && at === 0))}
            chosen={chosen}
            onChoose={choose}
          />
        ))}
        {!lockedWhy && (
          <p>
            <Button
              control={control('studio.addPerson')}
              kind="paper"
              label={t('person.add')}
              disabledWhy={canAddPerson(content) ? undefined : t('person.most')}
              onClick={() => change((now) => addPerson(freeId('person', now.characters))(now))}
            />
          </p>
        )}
      </div>
      <aside data-private>
        {fact ? (
          <FactPanel
            key={fact.id}
            fact={fact}
            heading={beside}
            onDrop={() => drop(fact.id)}
            onOpen={() => open(fact.id)}
            onHide={() => hide(fact.id)}
          />
        ) : gone ? (
          <div role="status">
            <p>{t('fact.gone')}</p>
            <Button
              control={control('studio.fact.undo')}
              kind="paper"
              label={t('fact.undo')}
              onClick={() => {
                change(undo(gone.before, gone.after));
                choose(gone.id);
                setGone(undefined);
              }}
            />
          </div>
        ) : (
          facts.length > 0 && <p className="soft">{t('fact.pickOne')}</p>
        )}
      </aside>
    </div>
  );
}

/** "place" is where this person stands in the scenario. It names their controls, because an ID can hold their name. */
type PersonProps = {
  person: Character;
  place: string;
  facts: Fact[];
  chosen: string | undefined;
  onChoose: (id: string) => void;
};

function Person({ person, place, facts, chosen, onChoose }: PersonProps) {
  const t = useTranslations('studio');
  const language = useLanguageName();
  const nameOf = useNameOf();
  const { content, change, lockedWhy: disabledWhy } = useStudio();
  const { id, languages } = person;
  const words = content.text.en?.characters?.[id];
  const name = nameOf(id);
  const at = (field: string) => ['characters', id, field];
  const known = (value: string, all: readonly string[]) => (all.includes(value) || !value ? [] : [value]);
  return (
    <section className="grid gap-4">
      <h2 className="heading">{t('person.heading', { name, age: person.age })}</h2>
      <div className="form-half">
        <TextField
          control={control('studio.person.name', place)}
          label={t('person.name')}
          autoComplete="off"
          value={words?.name ?? ''}
          disabledWhy={disabledWhy}
          onChange={(next) => change(write(['text', 'en', 'characters', id, 'name'], next))}
        />
        <Age person={person} place={place} />
        <SelectField
          control={control('studio.person.speech', place)}
          label={t('person.speaks', { name })}
          options={[
            { value: '', label: t('person.choose') },
            ...STYLES.map((style) => ({ value: style, label: t(`speech.${style}`) })),
            ...known(person.speechStyle ?? '', STYLES).map((value) => ({ value, label: value })),
          ]}
          value={person.speechStyle ?? ''}
          disabledWhy={disabledWhy}
          onChange={(next) => change(set(at('speechStyle'), next || undefined))}
        />
        <SelectField
          control={control('studio.person.figure', place)}
          label={t('person.figure')}
          options={[
            { value: '', label: t('person.choose') },
            ...FIGURES.map((figure) => ({ value: figure, label: t(`figures.${figure}`) })),
            ...known(person.figure ?? '', FIGURES).map((value) => ({ value, label: value })),
          ]}
          value={person.figure ?? ''}
          disabledWhy={disabledWhy}
          // Every figure has a voice of its own.
          onChange={(next) =>
            change((now) => set(at('voice'), next || undefined)(set(at('figure'), next || undefined)(now)))
          }
        />
      </div>
      {disabledWhy ? (
        <div className="field">
          <span className="work-label">{t('person.languages')}</span>
          <p>{inOrder(languages).map(language).join(', ')}</p>
        </div>
      ) : (
        <fieldset className="field">
          <legend>{t('person.languages')}</legend>
          <div className="flex flex-wrap gap-4">
            {inOrder([...offeredTo(languages), ...languages]).map((code) => {
              const isOn = languages.includes(code);
              return (
                <Checkbox
                  key={code}
                  control={control('studio.person.language', `${place}.${code}`)}
                  label={language(code)}
                  on={isOn}
                  disabledWhy={isOn && languages.length === 1 ? t('person.oneLanguage') : undefined}
                  onChange={(on) =>
                    change(
                      set(
                        at('languages'),
                        on ? inOrder([...languages, code]) : languages.filter((one) => one !== code),
                      ),
                    )
                  }
                />
              );
            })}
          </div>
        </fieldset>
      )}
      <TextField
        control={control('studio.person.persona', place)}
        label={t('person.persona', { name })}
        help={t('person.personaNote')}
        rows={4}
        value={words?.persona ?? ''}
        disabledWhy={disabledWhy}
        onChange={(next) => change(write(['text', 'en', 'characters', id, 'persona'], next))}
      />
      <Known name={name} place={place} facts={facts} chosen={chosen} onChoose={onChoose} of={id} />
    </section>
  );
}

function Age({ person: { id, age }, place }: Pick<PersonProps, 'person' | 'place'>) {
  const t = useTranslations('studio.person');
  const { change, lockedWhy } = useStudio();
  // What is typed stands until it is a number again, so that somebody can clear the box and write another.
  const [typed, setTyped] = useState<string>();
  const read = (value: string) => (/^\d{1,3}$/.test(value.trim()) ? Number(value) : Number.NaN);
  const isAge = (value: string) => read(value) <= OLDEST;
  return (
    <TextField
      control={control('studio.person.age', place)}
      label={t('age')}
      autoComplete="off"
      value={typed === undefined || (isAge(typed) && read(typed) !== age) ? String(age) : typed}
      disabledWhy={lockedWhy}
      check={(value) => (isAge(value) ? undefined : t('ageWrong'))}
      onChange={(next) => {
        setTyped(next);
        if (isAge(next)) change(set(['characters', id, 'age'], read(next)));
      }}
    />
  );
}

type KnownProps = Omit<PersonProps, 'person'> & { name: string; of: string };

/** Every fact, open or secret. A secret always shows its lock, and what stands for it until it is out. */
function Known({ name, place, facts, chosen, onChoose, of }: KnownProps) {
  const t = useTranslations('studio.fact');
  const { content, change, lockedWhy, seesSecrets } = useStudio();
  const words = content.text.en?.facts;
  const add = () => {
    const id = freeId('fact', content.facts);
    change(addFact(id, of));
    onChoose(id);
  };
  return (
    <div data-private>
      <h3 className="heading mb-2">{t('knows', { name })}</h3>
      {!seesSecrets && <p className="small soft">{t('place')}</p>}
      <ul className="list">
        {facts.map(({ id, visibility }) => {
          const isSecret = visibility === 'hidden';
          const tell = words?.[id]?.tell;
          const fact = words?.[id]?.fact ?? t('unwritten');
          return (
            <li key={id}>
              <div className="flex-1">
                <Button
                  className="text-start"
                  control={control('studio.fact.row', id)}
                  kind="text"
                  label={fact}
                  expanded={id === chosen}
                  onClick={() => onChoose(id)}
                />
                <p className="small soft">{!isSecret ? t('fromStart') : tell ? t('until', { tell }) : t('noTell')}</p>
              </div>
              <Tag icon={isSecret ? LockIcon : EyeIcon} tone={isSecret ? 'plain' : 'soft'}>
                {t(isSecret ? 'secret' : 'open')}
              </Tag>
            </li>
          );
        })}
      </ul>
      {!lockedWhy && <Button control={control('studio.fact.add', place)} kind="text" label={t('add')} onClick={add} />}
    </div>
  );
}
