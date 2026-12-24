import type { CopilotScreen } from '@caresim/contracts';
import { LIMITS, RAW_LENGTH_FACTOR } from '@caresim/contracts';
import type { ControlEntry, ControlList } from '@caresim/ui';
import { namedControl } from './list.ts';

/** One control as the Copilot is shown it (API 3). */
export type ShownControl = CopilotScreen['controls'][number];

export interface ControlRegistry extends ControlList {
  find(id: string): ControlEntry | undefined;
  /** Everything on the page now, for the Copilot. What is closed to it is left out. */
  shown(): ShownControl[];
}

const letters = new Intl.Segmenter();
/** Counts letters as a person sees them, like the limits do. */
function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const seen = Array.from(letters.segment(text.slice(0, limit * RAW_LENGTH_FACTOR)), ({ segment }) => segment);
  return seen.slice(0, limit).join('');
}

const show = ({ id, label, kind, risk, value, disabledWhy, describe }: ControlEntry): ShownControl => ({
  id,
  label: shorten(label, LIMITS.controlLabel),
  kind: kind === 'list item' ? 'list_item' : kind,
  risk,
  state: {
    ...(value === undefined ? {} : { value: shorten(value, LIMITS.controlValue) }),
    disabled: Boolean(disabledWhy),
    ...(disabledWhy ? { why: shorten(disabledWhy, LIMITS.controlValue) } : {}),
  },
  describe: shorten(describe, LIMITS.controlValue),
});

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
    shown: () =>
      [...entries.values()].flatMap((entry) => {
        const named = namedControl(entry.id);
        return named && !named.closed ? [show(entry)] : [];
      }),
  };
}
