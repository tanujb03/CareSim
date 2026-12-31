'use client';
import './guest.css';
import type { Me, Role } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, ClipboardListIcon, FileCheck2Icon, HouseIcon, UserRoundIcon } from '@caresim/ui';
import door from '@caresim/ui/clay/door-open.webp';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { ComponentType } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { ALIVE, codeOf } from '../api/data.ts';
import { useEnter } from '../door/enter.ts';
import { markGuest } from '../landing/guest.ts';
import { useProblem } from '../language/problems.ts';
import { homeOf } from '../shell/roles.ts';
import { usePassed } from '../visit/moments.ts';

const PEOPLE = {
  trainee: UserRoundIcon,
  trainer: ClipboardListIcon,
  manager: HouseIcon,
  reviewer: FileCheck2Icon,
} as const satisfies Partial<Record<Role, ComponentType>>;
type GuestRole = keyof typeof PEOPLE;
const ROLES = Object.keys(PEOPLE) as GuestRole[];

/** Each lands where there is something to do. For Asha that is Mr. Joshi, because nobody has set her a visit. */
const placeOf = (me: Me): string =>
  me.active?.roles.includes('trainee') && me.demoScenarioId ? `/practise/${me.demoScenarioId}` : homeOf(me);

/** A free server that sleeps needs up to a minute (SDD 19). After this long the page says so. */
const SLEEPS = [4000];

/** Whose day a visitor wants to see (screen Guest). */
export function LookAround() {
  const t = useTranslations('guest');
  const waking = useTranslations('waking');
  const problem = useProblem();
  const router = useRouter();
  const { enter } = useEnter();
  useQuery(ALIVE);
  const { run, busy, error } = useAction(async (role: GuestRole) => {
    let me: Me;
    try {
      // The same guest again, if there is one already.
      me = await call('auth.guest', {});
    } catch (failed) {
      // Somebody with an account: their own pages are open to them.
      if (codeOf(failed) === 'FORBIDDEN') return router.replace('/');
      throw failed;
    }
    markGuest();
    const { antiForgery } = me;
    if (!me.active?.roles.includes(role)) me = await call('me.switch', { body: { role } }, { antiForgery });
    enter(me, placeOf(me), false);
  });
  const isFull = codeOf(error) === 'DEMO_LIMIT';
  const isSlow = usePassed(busy || undefined, SLEEPS) > 0;
  return (
    <main className="guest-page wall" data-theme="day">
      <img src={door.src} width={door.width} height={door.height} alt={t('door')} />
      <div className="guest-who">
        <h1 className="sign">{isFull ? t('full') : t('title')}</h1>
        {isFull ? (
          <>
            <p className="body">{t('fullToo')}</p>
            <div>
              <Button control={control('guest.landing')} label={t('toLanding')} href="/" />
            </div>
          </>
        ) : (
          <ul className="list" aria-busy={busy}>
            {ROLES.map((role) => (
              <Way key={role} role={role} onIn={() => void run(role)} />
            ))}
          </ul>
        )}
        <div role="status" className="empty:hidden">
          {isSlow && <p className="body">{waking('body')}</p>}
        </div>
        <div role="alert" className="empty:hidden">
          {error !== undefined && !isFull && (
            <>
              <p className="body">{problem(error)}</p>
              <Button control={control('guest.landing')} kind="text" label={t('toLanding')} href="/" />
            </>
          )}
        </div>
        <p className="small soft">{t('madeUp')}</p>
      </div>
    </main>
  );
}

function Way({ role, onIn }: { role: GuestRole; onIn: () => void }) {
  const t = useTranslations('guest');
  const Icon = PEOPLE[role];
  const name = t(`who.${role}`);
  return (
    <li>
      <Icon />
      <span className="flex-1">
        <strong className="block">{name}</strong>
        <span className="small soft block">{t(`does.${role}`)}</span>
      </span>
      <Button
        control={control('guest.goIn', role)}
        kind="text"
        label={`${t('goIn')}: ${name}`}
        shown={t('goIn')}
        onClick={onIn}
      />
    </li>
  );
}
