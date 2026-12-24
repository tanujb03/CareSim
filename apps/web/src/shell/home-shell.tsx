'use client';
import type { Me } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { BottomNavigation, DoorOpenIcon, type FewPlaces, type Place, SideNavigation } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { codeOf, ME } from '../api/data.ts';
import { useLook } from '../providers.tsx';
import { Gate } from './gate.tsx';

/** Trainees have the phone's frame. Whoever also has another role in this centre works, and has the laptop's. */
export const isTrainee = ({ active }: Me): boolean => active?.roles.every((role) => role === 'trainee') ?? false;

/** The frame of every page for people who are signed in. */
export function HomeShell({ children }: { children: ReactNode }) {
  const query = useQuery(ME);
  const data = useQueryClient();
  const router = useRouter();
  const look = useLook();
  const signedOut = codeOf(query.error) === 'UNAUTHENTICATED';
  useEffect(() => {
    if (!signedOut) return;
    // Nothing of the last person stays in memory.
    data.clear();
    router.replace('/sign-in');
  }, [signedOut, data, router]);
  const me = query.data;
  useEffect(() => {
    if (me) look({ ...me.settings, keep: !me.sharedPhone });
  }, [me, look]);
  if (signedOut) return <Bare />;
  if (!me)
    return (
      <Bare>
        <Gate query={query}>{() => null}</Gate>
      </Bare>
    );
  return isTrainee(me) ? <Phone>{children}</Phone> : <Laptop me={me}>{children}</Laptop>;
}

/** The wall alone, while it is not known who is here. */
const Bare = ({ children }: { children?: ReactNode }) => <main className="wall min-h-dvh">{children}</main>;

function usePlaces(): FewPlaces {
  const t = useTranslations('shell');
  const path = usePathname();
  // Only pages that exist. The others join with the chapters that build them.
  const place = (name: 'visits', href: string, icon: Place['icon']): Place => ({
    ...{ control: control(`nav.${name}`), label: t(name), href, icon, current: path.startsWith(href) },
  });
  return [place('visits', '/visits', DoorOpenIcon)];
}

/** The wall, and the dado as a bar in reach of the thumb. */
function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="wall flex min-h-dvh flex-col">
      <main className="grow px-4 pt-6 pb-6">{children}</main>
      <div className="sticky bottom-0">
        <BottomNavigation places={usePlaces()} />
      </div>
    </div>
  );
}

/** The dado turns into the left side. Under 760px it is a row on top. */
function Laptop({ me, children }: { me: Me; children: ReactNode }) {
  const t = useTranslations('shell');
  return (
    <div className="wall-soft work frame-work">
      <SideNavigation brand={t('brand')} places={usePlaces().filter((place) => place !== undefined)} who={me.name} />
      <main>{children}</main>
    </div>
  );
}
