'use client';
import { Tabs as RadixTabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { type Control, useControl } from './controls.tsx';
import { Link } from './link.tsx';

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

export interface TabLinksProps {
  label: string;
  links: { control: Control; label: string; href: string; here: boolean }[];
}

/** The parts of one thing, each on a page of its own. They look like tabs, and lead like links. */
export function TabLinks({ label, links }: TabLinksProps) {
  return (
    <nav className="tabs" aria-label={label}>
      {links.map((link) => (
        <TabLink key={link.href} {...link} />
      ))}
    </nav>
  );
}

function TabLink({ control, label, href, here }: TabLinksProps['links'][number]) {
  return (
    <Link {...useControl(control, { label, kind: 'link' })} href={href} aria-current={here ? 'page' : undefined}>
      {label}
    </Link>
  );
}
