'use client';
import { Tabs as RadixTabs } from 'radix-ui';
import type { ComponentType, ReactNode } from 'react';
import { type Control, useControl } from './controls.tsx';
import { Link } from './link.tsx';
import { useWords } from './words.tsx';

export interface Place {
  control: Control;
  label: string;
  href: string;
  icon: ComponentType;
  /** The page the person is on. */
  current?: boolean;
  /** Only where something waits for this person. */
  count?: number;
}

function PlaceLink({ control, label, href, icon: Icon, current, count }: Place) {
  const registered = useControl(control, { label, kind: 'link' });
  return (
    <Link {...registered} href={href} aria-current={current ? 'page' : undefined}>
      <Icon />
      {label}
      {count ? <span className="count">{count}</span> : null}
    </Link>
  );
}

export interface SideNavigationProps {
  brand: string;
  places: Place[];
  /** Who is signed in, and as what. */
  who?: ReactNode;
  /** The Copilot's perch, at the foot of the band. */
  perch?: ReactNode;
}

/** On laptops the dado turns into the left side. Under 760px it is a row on top. */
export function SideNavigation({ brand, places, who, perch }: SideNavigationProps) {
  return (
    <nav className="nav dado dado--side" aria-label={useWords()('nav.main')}>
      <div className="brand">{brand}</div>
      {places.map((place) => (
        <PlaceLink key={place.control.id} {...place} />
      ))}
      {who && <div className="nav-who">{who}</div>}
      {perch}
    </nav>
  );
}

/** Four places at most, beside the Copilot. */
export type FewPlaces = [Place, Place?, Place?, Place?];

/** The lower bar on phones. */
export function BottomNavigation({ places, perch }: { places: FewPlaces; perch?: ReactNode }) {
  return (
    <nav className="dado tab-bar" aria-label={useWords()('nav.main')}>
      {places.map((place) => place && <PlaceLink key={place.control.id} {...place} />)}
      {perch}
    </nav>
  );
}

export interface TabsProps {
  label: string;
  tabs: { id: string; control: Control; label: string }[];
  value: string;
  onChange: (id: string) => void;
  /** The list they all show, in the chosen view. */
  children: ReactNode;
}

/** Views of the same list. They never lead to another place. */
export function Tabs({ label, tabs, value, onChange, children }: TabsProps) {
  return (
    <RadixTabs.Root value={value} onValueChange={onChange}>
      <RadixTabs.List className="tabs" aria-label={label}>
        {tabs.map((tab) => (
          <Tab key={tab.id} {...tab} />
        ))}
      </RadixTabs.List>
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
