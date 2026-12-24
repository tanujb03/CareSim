'use client';
import type { ComponentType, MouseEvent, Ref } from 'react';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';
import { TriangleAlertIcon } from './icons.ts';
import { Link } from './link.tsx';

export type ButtonKind = 'clay' | 'chalk' | 'paper' | 'text' | 'final';

export interface ButtonProps {
  control: Control;
  /** Says what happens: "Start practice", not "Submit". */
  label: string;
  /** Shown instead of the label under 760px. The spoken name stays the label. */
  shortLabel?: string;
  /** Shown instead of the label on every width, when the words around it say the rest. */
  shown?: string;
  /** It opens or closes something right below it. */
  expanded?: boolean;
  /** Clay is the one thing a screen is for. Chalk is the same on the dado. Final cannot be undone. */
  kind?: ButtonKind;
  icon?: ComponentType;
  /** Shows only the icon. The label is then its spoken name. */
  iconOnly?: boolean;
  /** How many are waiting, beside the icon. The label must say it too. */
  count?: number;
  /** Makes it a link, for going somewhere. */
  href?: string;
  type?: 'button' | 'submit';
  /** Turns the button off. Also say it in words nearby. */
  disabledWhy?: string | undefined;
  /** A marigold ring, only while the Copilot asks a person to press. */
  guided?: boolean;
  className?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  control,
  label,
  shortLabel,
  shown = label,
  expanded,
  kind = 'clay',
  icon,
  iconOnly = false,
  count,
  href,
  type = 'button',
  disabledWhy,
  guided = false,
  className,
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  const asLink = href !== undefined && !disabledWhy;
  const registered = useControl(control, { label, kind: asLink ? 'link' : 'button', disabledWhy });
  const Icon = icon ?? (kind === 'final' ? TriangleAlertIcon : undefined);
  const shared = {
    // Whatever Radix adds when a button opens something, such as aria-expanded.
    ...rest,
    ...registered,
    className: classes(
      'btn',
      kind !== 'clay' && `btn--${kind}`,
      iconOnly && 'btn--icon',
      guided && 'is-guided',
      className,
    ),
    'aria-label': iconOnly || shortLabel || shown !== label ? label : undefined,
    ...(expanded === undefined ? {} : { 'aria-expanded': expanded }),
    onClick,
  };
  const inside = (
    <>
      {Icon && <Icon />}
      {count ? <span aria-hidden="true">{count}</span> : null}
      {!iconOnly && (shortLabel ? <span className="wide-only">{shown}</span> : shown)}
      {shortLabel && <span className="narrow-only">{shortLabel}</span>}
    </>
  );
  if (asLink) {
    return (
      <Link {...shared} href={href}>
        {inside}
      </Link>
    );
  }
  return (
    <button {...shared} ref={ref} type={type} disabled={Boolean(disabledWhy)}>
      {inside}
    </button>
  );
}
