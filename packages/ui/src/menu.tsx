'use client';
import { DropdownMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import { type Control, useControl } from './controls.tsx';
import { insideMain } from './place.ts';

export interface MenuItem {
  control: Control;
  label: string;
  onChoose: () => void;
  /** Cannot be undone, so it is red. */
  final?: boolean;
}

export interface MenuProps {
  /** The spoken name of the list. */
  label: string;
  items: MenuItem[];
  /** The one button that opens it. */
  children: ReactNode;
  /** Opened by something else too, such as Enter on a row. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Menu({ label, items, children, ...state }: MenuProps) {
  return (
    <DropdownMenu.Root modal={false} {...state}>
      <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Portal container={insideMain()}>
        <DropdownMenu.Content className="menu" aria-label={label} align="end" collisionPadding={8} sideOffset={4}>
          {items.map((item) => (
            <Item key={item.control.id} {...item} />
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Item({ control, label, onChoose, final }: MenuItem) {
  const registered = useControl(control, { label, kind: 'list item' });
  return (
    <DropdownMenu.Item {...registered} className={final ? 'menu-row is-final' : 'menu-row'} onSelect={onChoose}>
      {label}
    </DropdownMenu.Item>
  );
}
