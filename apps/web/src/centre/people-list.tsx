'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, type Column, EllipsisIcon, MailIcon, Search, Table, Tabs, Tag } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { batches, people, type View } from '../api/centre.ts';
import { useMay, useMe } from '../api/data.ts';
import { useLastSeen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { canMove } from './move.ts';
import { useNewCode } from './new-code.tsx';
import { loginOf, moreButtonOf, useRoles } from './person.ts';

// Each comes when it is needed.
const PersonMenu = lazy(() => import('./person-menu.tsx'));
const RenameDialog = lazy(() => import('./rename-dialog.tsx'));
const RolesDialog = lazy(() => import('./roles-dialog.tsx'));
const MoveDialog = lazy(() => import('./move-dialog.tsx'));
const RemoveDialog = lazy(() => import('./remove-dialog.tsx'));

const VIEWS: readonly View[] = ['everyone', 'trainees', 'staff', 'invited'];
/** Somebody types faster than this, so a search does not start at every letter. */
const PAUSE = 250;

function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), PAUSE);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/** The search, the four views and the list of the screen People. */
export default function PeopleList() {
  const t = useTranslations('people');
  const [typed, setTyped] = useState('');
  const [view, setView] = useState<View>('everyone');
  const search = useSettled(typed.trim());
  return (
    <Tabs
      label={t('views')}
      tabs={VIEWS.map((id) => ({ id, control: control('people.view', id), label: t(id) }))}
      value={view}
      onChange={(id) => setView(VIEWS.find((one) => one === id) ?? 'everyone')}
      beside={
        <Search
          control={control('people.search')}
          label={t('search')}
          placeholder={t('searchIn')}
          value={typed}
          onChange={setTyped}
        />
      }
    >
      <List view={view} search={search} />
    </Tabs>
  );
}

type Asked = { what: 'rename' | 'roles' | 'move' | 'remove'; person: Person };

function List({ view, search }: { view: View; search: string }) {
  const t = useTranslations('people');
  const me = useMe();
  const may = useMay();
  const rolesOf = useRoles();
  const lastSeen = useLastSeen();
  // How many pages, for this question. Another one begins with its first page, and what is open stays open.
  const about = `${view} ${search}`;
  const [shown, setShown] = useState({ about, most: 1 });
  const most = shown.about === about ? shown.most : 1;
  const query = useQuery(people(me, view, search, most));
  const { data: known = [] } = useQuery(batches(me));
  const [menu, setMenu] = useState<string>();
  const [chosen, setChosen] = useState<string>();
  const [asked, setAsked] = useState<Asked>();
  const [said, setSaid] = useState('');
  const newCode = useNewCode(({ id }) => moreButtonOf(id)());

  const does = ({ roles, batches: own }: Person) =>
    [rolesOf(roles), ...(roles.includes('trainee') ? own.map((batch) => batch.name) : [])].join(', ');
  const open = (id: string | undefined) => {
    setMenu(id);
    if (id !== undefined) setChosen(id);
  };
  const choose = (what: Asked['what'] | 'code', person: Person) => {
    setSaid('');
    if (what === 'code') newCode.make(person);
    else setAsked({ what, person });
  };
  const close = () => setAsked(undefined);
  const ends = {
    onClose: close,
    onDone: (words: string) => {
      setSaid(words);
      // It may have been closed while it worked, and another one opened.
      setAsked((now) => (now === asked ? undefined : now));
    },
  };

  const columns: Column<Person>[] = [
    { id: 'name', title: t('name'), phone: 'name', cell: ({ name }) => name },
    { id: 'login', title: t('login'), phone: 'visit', cell: loginOf },
    {
      ...{ id: 'does', title: t('does'), phone: 'reason' },
      cell: (person) =>
        person.status === 'invited' ? (
          <>
            <Tag icon={MailIcon} tone="soft">
              {t('invited')}
            </Tag>
            {person.roles.some((role) => role !== 'trainee') && (
              <span className="small soft block">{t('codeHint')}</span>
            )}
          </>
        ) : (
          does(person)
        ),
    },
    { id: 'seen', title: t('lastSeen'), phone: 'time', cell: (person) => lastSeen(person.lastSeen) },
    {
      ...{ id: 'more', title: t('actions'), quiet: true, phone: 'act' },
      cell: (person) => {
        const { id, name } = person;
        const more = {
          ...{ control: control('people.more', id), label: t('more', { name }) },
          ...{ kind: 'paper' as const, icon: EllipsisIcon, iconOnly: true },
        };
        return (
          // Pressed before the menu has come: it opens as soon as it is there.
          <Suspense fallback={<Button {...more} onClick={() => open(id)} />}>
            <PersonMenu
              person={person}
              self={id === me.active?.id}
              canMove={canMove(person, known)}
              open={menu === id}
              onOpenChange={(is) => open(is ? id : undefined)}
              onChoose={(what) => choose(what, person)}
            >
              <Button {...more} />
            </PersonMenu>
          </Suspense>
        );
      },
    },
  ];
  // The people of the demo are there for every guest, so nothing about them can be changed.
  const shownHere = columns.filter(({ id }) => id !== 'more' || may('people.rename'));

  return (
    <>
      <div role="status" className="empty:hidden">
        {said && <p className="mb-3">{said}</p>}
      </div>
      <div role="alert" className="empty:hidden">
        {newCode.wrong && <p className="mb-3">{newCode.wrong}</p>}
      </div>
      <Gate query={query}>
        {({ items, more }) =>
          items.length === 0 ? (
            <p>{t('none')}</p>
          ) : (
            <>
              <Table
                label={t('table')}
                // The people of the demo are there for every guest, so nothing about them can be changed.
                columns={columns.filter(({ id }) => id !== 'more' || may('people.rename'))}
                rows={items}
                rowId={({ id }) => id}
                rowName={({ name }) => name}
                control={control('people.row')}
                chosen={chosen}
                onChoose={({ id }) => setChosen(id)}
                onOpen={({ id }) => open(id)}
              />
              {more && (
                <Button
                  control={control('people.showMore')}
                  kind="text"
                  label={t('showMore')}
                  onClick={() => setShown({ about, most: most + 1 })}
                />
              )}
            </>
          )
        }
      </Gate>
      {asked && (
        <Suspense>
          {asked.what === 'rename' && <RenameDialog person={asked.person} {...ends} />}
          {asked.what === 'roles' && <RolesDialog person={asked.person} {...ends} />}
          {asked.what === 'move' && <MoveDialog person={asked.person} known={known} {...ends} />}
          {asked.what === 'remove' && <RemoveDialog person={asked.person} {...ends} />}
        </Suspense>
      )}
      {newCode.box}
    </>
  );
}
