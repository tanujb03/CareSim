'use client';
import type { Me } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import {
  BellIcon,
  BottomNavigation,
  ClipboardListIcon,
  DoorOpenIcon,
  type FewPlaces,
  GraduationCapIcon,
  HistoryIcon,
  HomeIcon,
  InboxIcon,
  ListChecksIcon,
  MapIcon,
  type Place,
  SettingsIcon,
  SideNavigation,
  UserRoundIcon,
  UsersIcon,
} from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { queue } from '../review/data.ts';
import { waiting } from '../studio/data.ts';
import { isManager, isReviewer, isTrainee, isTrainer } from './roles.ts';
import { SignedIn } from './signed-in.tsx';

/** The frame of every page for people who are signed in. */
export function HomeShell({ children }: { children: ReactNode }) {
  return (
    <SignedIn>
      {(me) => (isTrainee(me) ? <Phone me={me}>{children}</Phone> : <Laptop me={me}>{children}</Laptop>)}
    </SignedIn>
  );
}

function usePlaces(me: Me): Place[] {
  const t = useTranslations('shell');
  const path = usePathname();
  const isAt = (href: string) => path === href || path.startsWith(`${href}/`);
  type Name =
    | 'visits'
    | 'practise'
    | 'people'
    | 'assignments'
    | 'reviews'
    | 'review'
    | 'try'
    | 'scenarios'
    | 'batches'
    | 'coverage'
    | 'activity'
    | 'settings'
    | 'messages'
    | 'me';
  // Only pages that exist. The others join with the chapters that build them.
  const place = (name: Name, icon: Place['icon'], href = `/${name}`, also = href): Place => ({
    ...{ control: control(`nav.${name}`), label: t(name), href, icon },
    current: isAt(href) || isAt(also),
  });
  const forReview = useQuery({ ...waiting(me), enabled: isReviewer(me) }).data?.length ?? 0;
  const toReview = useQuery({ ...queue(me, 'waiting'), enabled: isTrainer(me) }).data?.length ?? 0;
  const own = place('me', UserRoundIcon);
  // A trainee's messages hang beside the visits.
  if (isTrainee(me)) return [place('visits', DoorOpenIcon, '/visits', '/messages'), place('practise', HomeIcon), own];
  const centre = [
    place('people', UsersIcon, '/centre/people'),
    place('batches', GraduationCapIcon, '/centre/batches', '/batches'),
    place('coverage', ListChecksIcon, '/centre/coverage'),
    place('activity', HistoryIcon, '/centre/activity'),
    // Everything on that page changes the centre, which a guest shares with all others.
    ...(me.allowed.includes('centre.update') ? [place('settings', SettingsIcon, '/centre/settings')] : []),
  ];
  const batches = isTrainer(me) ? [place('batches', UsersIcon)] : [];
  const course = isReviewer(me) ? [place('coverage', ListChecksIcon, '/centre/coverage')] : [];
  const visits = isTrainer(me) ? [place('assignments', ClipboardListIcon)] : [];
  const studio = isTrainer(me) || isReviewer(me) || isManager(me) ? [place('scenarios', MapIcon)] : [];
  const reviews = isReviewer(me) ? [{ ...place('reviews', InboxIcon), count: forReview }] : [];
  const review = isTrainer(me) ? [{ ...place('review', InboxIcon), count: toReview }] : [];
  const trying = isTrainer(me) || isReviewer(me) ? [place('try', DoorOpenIcon)] : [];
  const work = [...review, ...reviews, ...visits, ...studio, ...(isManager(me) ? centre : [...batches, ...course])];
  return [...work, ...trying, { ...place('messages', BellIcon), count: me.unread }, own];
}

/** The wall, and the dado as a bar in reach of the thumb. */
function Phone({ me, children }: { me: Me; children: ReactNode }) {
  return (
    <div className="wall flex min-h-dvh flex-col">
      <main className="w-full max-w-[var(--width-text)] grow px-4 pt-6 pb-6">{children}</main>
      <div className="sticky bottom-0">
        <BottomNavigation places={usePlaces(me) as FewPlaces} />
      </div>
    </div>
  );
}

/** The dado turns into the left side. Under 760px it is a row on top. */
function Laptop({ me, children }: { me: Me; children: ReactNode }) {
  const t = useTranslations();
  const { active, memberships } = me;
  const who = (
    <>
      {me.name}
      <br />
      {active?.roles.map((role) => t(`roles.${role}`)).join(', ')}
      {memberships.length > 1 && (
        <>
          <br />
          {active?.centre}
        </>
      )}
    </>
  );
  return (
    <div className="wall-soft work frame-work">
      <SideNavigation brand={t('shell.brand')} places={usePlaces(me)} who={who} />
      <main>
        <div>{children}</div>
      </main>
    </div>
  );
}
