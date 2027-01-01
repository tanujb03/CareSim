'use client';
import { type ControlName, control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

type SmallDoorProps = {
  name: ControlName;
  id: string;
  title: string;
  /** Left out: the door is shut, and the words below say why. */
  href?: string;
  children?: ReactNode;
};

/** One visit in a list (screen "Practise"). The words below its title also say why a door is shut. */
export function SmallDoor({ name, id, title, href, children }: SmallDoorProps) {
  const goIn = useTranslations('visits')(name === 'visits.continue' ? 'continue' : 'goIn');
  return (
    <li>
      <span className={href ? 'clay small-door small-door--open' : 'clay small-door'} />
      <span className="grid flex-1 gap-1">
        <b className="label">{title}</b>
        {children && <span className="small soft">{children}</span>}
      </span>
      {href && <Button control={control(name, id)} kind="text" label={`${goIn}. ${title}`} shown={goIn} href={href} />}
    </li>
  );
}
