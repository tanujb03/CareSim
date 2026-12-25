'use client';
import { Tabs as RadixTabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { type Control, useControl } from './controls.tsx';

export interface TabsProps {
  label: string;
  tabs: { id: string; control: Control; label: string }[];
  value: string;
  onChange: (id: string) => void;
  /** Stands in the same line, before the tabs, such as a search. */
  beside?: ReactNode;
  /** The list they all show, in the chosen view. */
  children: ReactNode;
}

/** Views of the same list. They never lead to another place. */
export function Tabs({ label, tabs, value, onChange, beside, children }: TabsProps) {
  const list = (
    <RadixTabs.List className="tabs" aria-label={label}>
      {tabs.map((tab) => (
        <Tab key={tab.id} {...tab} />
      ))}
    </RadixTabs.List>
  );
  return (
    <RadixTabs.Root value={value} onValueChange={onChange}>
      {beside ? (
        <div className="tabs-line">
          {beside}
          {list}
        </div>
      ) : (
        list
      )}
      <RadixTabs.Content value={value}>{children}</RadixTabs.Content>
    </RadixTabs.Root>
  );
}

function Tab({ id, control, label }: TabsProps['tabs'][number]) {
  return (
    <RadixTabs.Trigger {...useControl(control, { label, kind: 'choice' })} value={id}>
      {label}
    </RadixTabs.Trigger>
  );
}
