'use client';
import { control } from '@caresim/copilot/studio';
import {
  Button,
  Checkbox,
  CheckIcon,
  GraduationCapIcon,
  HouseIcon,
  SelectField,
  Tag,
  TriangleAlertIcon,
} from '@caresim/ui';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useDate } from '../language/day.ts';
import { type Aim, useAims } from './aims.ts';
import { useAt } from './at.ts';
import { canAddGoal, canUse, dropGoal, setShown, shownBy } from './edits.ts';
import { OPENING } from './events.ts';
import { useStudio } from './frame.tsx';
import { useEventName } from './names.ts';

const GoalDialog = lazy(() => import('./goal-dialog.tsx'));
const addButton = () => document.querySelector<HTMLElement>('[data-control="studio.goal.add"]');

/** The screen StudioGoals: what a trainee should learn here, and what shows it. */
export default function Goals() {
  const t = useTranslations('studio.aims');
  const { content, lockedWhy } = useStudio();
  const { of } = useAims();
  // A finding of the checker leads to one goal, such as "criteria." and its ID.
  const [, wanted] = useAt().split('.');
  const [chosen, setChosen] = useState(wanted ?? content.criteria[0]?.id);
  const [isAdding, setAdding] = useState(false);
  const beside = useRef<HTMLHeadingElement>(null);
  const choose = (id: string) => {
    setChosen(id);
    requestAnimationFrame(() => beside.current?.focus());
  };
  useEffect(() => {
    if (wanted) beside.current?.focus();
  }, [wanted]);
  const at = content.criteria.find(({ id }) => id === chosen);
  return (
    <div className="cols-side">
      <div className="grid gap-4">
        {content.criteria.length === 0 ? (
          <p>{t('none')}</p>
        ) : (
          <ul className="list" aria-label={t('list')}>
            {content.criteria.map(({ id, kind }) => {
              const aim = of(id);
              const count = shownBy(content, id).length;
              return (
                <li key={id} className="flex-wrap">
                  {kind === 'official' ? <GraduationCapIcon /> : <HouseIcon />}
                  <div className="flex-1">
                    <Button
                      className="text-start"
                      control={control('studio.goal.row', id)}
                      kind="text"
                      label={aim?.text ?? t('unknown')}
                      expanded={id === chosen}
                      onClick={() => choose(id)}
                    />
                    <p className="small soft">
                      {kind === 'centre' ? t('byCentre') : aim?.course ? t('fromCourse', aim.course) : t('course')}
                    </p>
                  </div>
                  <Tag icon={count > 0 ? CheckIcon : TriangleAlertIcon} tone={count > 0 ? 'plain' : 'safety'}>
                    {count > 0 ? t('can', { count }) : t('cannot')}
                  </Tag>
                </li>
              );
            })}
          </ul>
        )}
        {!lockedWhy && (
          <p>
            <Button
              control={control('studio.goal.add')}
              kind="paper"
              label={t('add')}
              disabledWhy={canAddGoal(content) ? undefined : t('most')}
              onClick={() => setAdding(true)}
            />
          </p>
        )}
      </div>
      <aside className="form">
        {at ? (
          <>
            <h2 ref={beside} tabIndex={-1} className="heading wrap-anywhere">
              {of(at.id)?.text ?? t('unknown')}
            </h2>
            <Shows key={at.id} id={at.id} />
            <Source aim={of(at.id)} isCentre={at.kind === 'centre'} />
            <Drop id={at.id} />
          </>
        ) : (
          content.criteria.length > 0 && <p className="soft">{t('pickOne')}</p>
        )}
      </aside>
      <Suspense>
        {isAdding && <GoalDialog returnTo={addButton} onClose={() => setAdding(false)} onAdded={choose} />}
      </Suspense>
    </div>
  );
}

/** What shows it: whatever good can happen in this scenario, and anything else of the library. */
function Shows({ id }: { id: string }) {
  const t = useTranslations('studio');
  const { content, change, lockedWhy } = useStudio();
  const { events, rubric } = content;
  const shown = shownBy(content, id);
  const row = rubric.find(({ criterionId }) => criterionId === id);
  const nameOf = useEventName();
  const here = events.filter(({ group }) => group === 'good' || group === 'body').map(({ id: event }) => event);
  // What was ticked when this opened comes first. After that everything stays where it stands, so nothing jumps under
  // the finger.
  const [first] = useState(shown);
  const listed = [...new Set([...first, ...here, ...shown])];
  const left = OPENING.filter((event) => event !== 'named_hidden_fact' && !listed.includes(event));
  const others = left.filter((event) => canUse(content, event));
  return (
    <>
      <fieldset className="field">
        <legend className="work-label">{t('aims.shows')}</legend>
        {listed.map((event) => (
          <Checkbox
            key={event}
            control={control('studio.goal.shows', `${id}.${event}`)}
            label={nameOf(event)}
            on={shown.includes(event)}
            disabledWhy={lockedWhy}
            onChange={(on) => change(setShown(id, event, on))}
          />
        ))}
      </fieldset>
      {!lockedWhy && others.length > 0 && (
        <SelectField
          control={control('studio.goal.more', id)}
          label={t('aims.more')}
          options={[
            { value: '', label: t('aims.choose') },
            ...others.map((event) => ({ value: event, label: nameOf(event) })),
          ]}
          value=""
          onChange={(event) => event && change(setShown(id, event, true))}
        />
      )}
      {!lockedWhy && others.length < left.length && <p className="small soft">{t('aims.full')}</p>}
      <p className="small soft">{t(row?.judgedBy === 'judgement' ? 'aims.byAi' : 'aims.byRules')}</p>
    </>
  );
}

/** Where it comes from. The words of a course are never changed here, and nobody can take a centre's for them. */
function Source({ aim, isCentre }: { aim: Aim | undefined; isCentre: boolean }) {
  const t = useTranslations('studio.aims');
  const date = useDate();
  if (isCentre) return <p className="small soft">{t('centreSays')}</p>;
  if (!aim?.course) return null;
  const { sourceUrl, checkedOn } = aim.course;
  return (
    <div>
      <Button control={control('studio.goal.source')} kind="text" label={t('source')} href={sourceUrl} />
      <p className="small soft">{t('checked', { day: date(`${checkedOn}T06:30:00Z`) })}</p>
    </div>
  );
}

function Drop({ id }: { id: string }) {
  const t = useTranslations('studio.aims');
  const { change, lockedWhy } = useStudio();
  if (lockedWhy) return null;
  return (
    <p>
      <Button
        control={control('studio.goal.drop', id)}
        kind="text"
        label={t('drop')}
        onClick={() => change(dropGoal(id))}
      />
    </p>
  );
}
