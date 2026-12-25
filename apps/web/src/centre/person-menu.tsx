'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Menu, type MenuItem } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

type PersonMenuProps = {
  person: Person;
  /** The person who is signed in. A new code would sign them out before they could read it. */
  self: boolean;
  /** They are a trainee, and there is another batch. */
  canMove: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (what: 'rename' | 'roles' | 'move' | 'code' | 'remove') => void;
  children: ReactNode;
};

/** What can be done with one person (screen People). Nothing critical: those open a question first (INV-10). */
export default function PersonMenu({ person, self, canMove, open, onOpenChange, onChoose, children }: PersonMenuProps) {
  const t = useTranslations('people');
  const { id, name, roles } = person;
  const items: MenuItem[] = [
    { control: control('people.openRename', id), label: t('rename'), onChoose: () => onChoose('rename') },
    { control: control('people.openRoles', id), label: t('change'), onChoose: () => onChoose('roles') },
    ...(canMove
      ? [{ control: control('people.openMove', id), label: t('move'), onChoose: () => onChoose('move') }]
      : []),
    ...(self
      ? []
      : [{ control: control('people.newCode', id), label: t('newCode'), onChoose: () => onChoose('code') }]),
    {
      control: control('people.openRemove', id),
      label: t(roles.includes('trainer') ? 'removeAndHandOver' : 'remove'),
      onChoose: () => onChoose('remove'),
      final: true,
    },
  ];
  return (
    <Menu label={t('more', { name })} items={items} open={open} onOpenChange={onOpenChange}>
      {children}
    </Menu>
  );
}
