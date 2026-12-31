'use client';
import './guest.css';
import type { Me } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { useTranslations } from 'use-intl';

/**
 * On every page of a guest: who they are just now, and the way to be somebody else (screen Guest). Here a guest may
 * review their own visit and approve their own scenario, because all four are one visitor. So it says that nobody else may.
 */
export function GuestBar({ me }: { me: Me }) {
  const t = useTranslations('guest');
  const [role = 'trainee'] = me.active?.roles ?? [];
  return (
    <aside className="guest-bar dado" aria-label={t('bar')}>
      <p>
        {t('you', { name: me.name, role })}
        {(role === 'trainer' || role === 'reviewer') && ` ${t(`own.${role}`)}`}
      </p>
      <Button control={control('guest.change')} kind="text" label={t('change')} href="/look-around" />
    </aside>
  );
}
