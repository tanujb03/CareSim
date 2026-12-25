import type { ControlEntry, ControlList } from '@caresim/ui';
import { namedControl } from './list.ts';

export interface ControlRegistry extends ControlList {
  find(id: string): ControlEntry | undefined;
  /** Everything on the page now, also what is closed to the Copilot. That one gets shownControls() of describe.ts. */
  entries(): ControlEntry[];
}

/** What is on the page at this moment. One for the whole app. */
export function createRegistry(): ControlRegistry {
  const entries = new Map<string, ControlEntry>();
  return {
    register(given) {
      // What somebody types into a closed control, such as a sign-in code, is not even kept here.
      const entry = namedControl(given.id)?.closed ? { ...given, value: undefined } : given;
      entries.set(entry.id, entry);
      // A control that is already back under the same name stays.
      return () => void (entries.get(entry.id) === entry && entries.delete(entry.id));
    },
    find: (id) => entries.get(id),
    entries: () => [...entries.values()],
  };
}
