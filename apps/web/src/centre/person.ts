'use client';
import type { CentreRole, Person } from '@caresim/contracts';
import { useTranslations } from 'use-intl';

/** What people call somebody. */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
export const loginOf = ({ login, email }: Person): string => email ?? login ?? '';

/** A sign-in code in two groups of three, which are easier to read out. */
export const spaced = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

/** The button of somebody's row, where the focus goes back to. */
export const moreButtonOf = (id: string) => () =>
  document.querySelector<HTMLElement>(`[data-control="people.more.${id}"]`) ??
  document.querySelector<HTMLElement>('[data-control="people.search"]');

export function useRoles(): (roles: readonly CentreRole[]) => string {
  const t = useTranslations('roles');
  return (roles) => roles.map((role) => t(role)).join(', ');
}
