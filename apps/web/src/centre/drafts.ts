import { useCallback, useState } from 'react';
import { CallFailed } from '../api/call.ts';

/** What the API has, and its number (API 1, "Editing"). */
export type Saved<V> = { rev: number; values: V };
/** Somebody saved the same thing in between: what they made of it, and what stood here. */
type Clash<V> = { by: string | undefined; at: string | undefined; theirs: V; yours: V; about: (keyof V)[] };
/** What a person is changing, and what they began from. A newer version that arrives meanwhile does not touch it. */
export type Draft<V> = { base: Saved<V>; values: V; clash?: Clash<V> };

/** In a list, such as languages or trainers, the order says nothing. */
const plain = (value: unknown) => JSON.stringify(Array.isArray(value) ? [...value].sort() : value);
export const same = (a: unknown, b: unknown) => plain(a) === plain(b);
const keysOf = <V extends object>(values: V) => Object.keys(values) as (keyof V)[];

/** Only what differs from the beginning. */
export function changesOf<V extends object>({ base, values }: Draft<V>): Partial<V> {
  const differ = keysOf(values).filter((key) => !same(values[key], base.values[key]));
  return Object.fromEntries(differ.map((key) => [key, values[key]])) as Partial<V>;
}

/** Who saved first, and when, as the API says it. */
export function whoWas(error: unknown): { by: string | undefined; at: string | undefined } {
  const details = (error instanceof CallFailed && error.details) || {};
  const [by, at]: unknown[] = [Reflect.get(details, 'by'), Reflect.get(details, 'at')];
  const name: unknown = typeof by === 'object' && by !== null ? Reflect.get(by, 'name') : undefined;
  return { by: typeof name === 'string' ? name : undefined, at: typeof at === 'string' ? at : undefined };
}

/**
 * Puts a draft on top of what somebody else saved first. What only they changed is theirs, what only this person changed
 * is this person's. Whatever they changed to something else than what stands here is said, so that nothing goes silently.
 */
export function meet<V extends object>(draft: Draft<V>, now: Saved<V>, error: unknown): Draft<V> {
  const { base, values: yours } = draft;
  const values = { ...yours };
  for (const key of keysOf(yours)) if (same(yours[key], base.values[key])) values[key] = now.values[key];
  const about = keysOf(yours).filter(
    (key) => !same(now.values[key], base.values[key]) && !same(now.values[key], yours[key]),
  );
  const { by, at } = whoWas(error);
  const clash = { by, at, theirs: now.values, yours, about };
  return { base: now, values, ...(about.length > 0 ? { clash } : {}) };
}

/** Everything somebody is changing on a page, each under its ID, so that looking at another one loses nothing. */
export function useDrafts<V extends object>() {
  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft<V>>>>({});
  const of = (id: string, saved: Saved<V>): Draft<V> => drafts[id] ?? { base: saved, values: saved.values };
  const put = useCallback((id: string, draft: Draft<V>) => setDrafts((all) => ({ ...all, [id]: draft })), []);
  const drop = useCallback(
    (id: string) => setDrafts(({ [id]: _, ...others }) => others as Readonly<Record<string, Draft<V>>>),
    [],
  );
  const change = (id: string, saved: Saved<V>, some: Partial<V>) =>
    setDrafts((all) => {
      const draft = all[id] ?? { base: saved, values: saved.values };
      return { ...all, [id]: { ...draft, values: { ...draft.values, ...some } } };
    });
  /** It is saved. What was typed while it was on its way stays. */
  const settle = (id: string, sent: Draft<V>, saved: Saved<V>) =>
    setDrafts(({ [id]: now, ...others }) =>
      now && !same(now.values, sent.values) ? { ...others, [id]: { base: saved, values: now.values } } : others,
    );
  return { of, put, drop, change, settle };
}

type Saving<V> = {
  send: (rev: number, changes: Partial<V>) => Promise<Saved<V>>;
  /** What the API has now. */
  load: () => Promise<Saved<V>>;
};

/**
 * Saves a draft. If somebody was first, but with something else, such as a new trainee in this batch, both go together.
 * If it was about the same thing, nothing is saved: this person chooses first.
 */
export async function saveDraft<V extends object>(
  draft: Draft<V>,
  { send, load }: Saving<V>,
): Promise<{ saved: Saved<V> } | { chooseFirst: Draft<V> }> {
  let mine = draft;
  for (;;) {
    const changes = changesOf(mine);
    if (Object.keys(changes).length === 0) return { saved: mine.base };
    try {
      return { saved: await send(mine.base.rev, changes) };
    } catch (error) {
      if (!(error instanceof CallFailed) || error.code !== 'EDIT_CONFLICT') throw error;
      mine = meet(mine, await load(), error);
      if (mine.clash) return { chooseFirst: mine };
    }
  }
}
