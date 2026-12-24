'use client';
import { type ControlEntry, type ControlMarks, useControl as useAnyControl } from '@caresim/ui';
import { type ControlName, control } from './list.ts';

type State = Pick<ControlEntry, 'label' | 'kind' | 'value' | 'disabledWhy'>;

/** For an element that is not one of the components of packages/ui. Those register themselves. */
export function useControl(name: ControlName, state: State, item?: string): ControlMarks {
  return useAnyControl(control(name, item), state);
}
