import type { ComponentType } from 'react';
import { classes } from './classes.ts';

export interface TagProps {
  icon: ComponentType;
  children: string;
  /** Safety is the only one with a colour. Soft needs nothing from the reader. */
  tone?: 'plain' | 'soft' | 'safety';
}

/** A state, as an icon and a word. One for each item. */
export function Tag({ icon: Icon, children, tone = 'plain' }: TagProps) {
  return (
    <span className={classes('tag', tone !== 'plain' && `tag--${tone}`)}>
      <Icon />
      {children}
    </span>
  );
}
