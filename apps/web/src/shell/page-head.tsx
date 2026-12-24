import { type ControlName, control } from '@caresim/copilot';
import { ArrowLeftIcon, Button } from '@caresim/ui';
import type { ReactNode } from 'react';

type PageHeadProps = { back: ControlName; backLabel: string; href: string; title: string; children?: ReactNode };

/** The way back, what this page is, and at most one thing to do with all of it. */
export function PageHead({ back, backLabel, href, title, children }: PageHeadProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button control={control(back)} kind="paper" icon={ArrowLeftIcon} iconOnly label={backLabel} href={href} />
      <h1 className="heading flex-1">{title}</h1>
      {children}
    </div>
  );
}
