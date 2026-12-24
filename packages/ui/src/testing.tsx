// Used by the tests only.
import { cleanup, render } from '@testing-library/react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { afterEach, vi } from 'vitest';
import { type Control, type ControlEntry, ControlListProvider } from './controls.tsx';
import { type Say, WordsProvider } from './words.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Shows the word's key and its values, so a test sees what was asked for. The real words are tested in apps/web. */
export const say: Say = (word, values) => [word, ...Object.values(values ?? {})].join(' ');

export const control = (id: string, risk: Control['risk'] = 'safe'): Control => ({ id, risk, describe: `About ${id}` });

/** Renders with words and a control list. "controls" holds what is registered at this moment. */
export function show(ui: ReactElement): {
  container: HTMLElement;
  unmount: () => void;
  controls: Map<string, ControlEntry>;
} {
  const controls = new Map<string, ControlEntry>();
  const list = {
    register(entry: ControlEntry) {
      controls.set(entry.id, entry);
      return () => controls.delete(entry.id);
    },
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <WordsProvider say={say}>
      <ControlListProvider list={list}>{children}</ControlListProvider>
    </WordsProvider>
  );
  const { container, unmount } = render(ui, { wrapper });
  return { container, unmount, controls };
}

/** Keeps a value, the way a page would. */
export function Keep<T>({ start, children }: { start: T; children: (value: T, set: (v: T) => void) => ReactNode }) {
  const [value, set] = useState(start);
  return children(value, set);
}

export function reducedMotion() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('reduce'),
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList,
  );
}
