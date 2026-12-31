import type { ScenarioContent, Version } from '@caresim/contracts';
import { ASK_AGAIN, codeOf, willPass } from '../api/data.ts';
import { whoWas } from '../centre/drafts.ts';
import { type Clash, meet, pick, put, same } from './merge.ts';

/** Changes save by themselves this long after the first of them, so whoever keeps typing loses no more than that. */
export const PAUSE = 1000;

export type Saving = {
  /** What stands on the page, saved or not. */
  readonly content: ScenarioContent;
  readonly at: 'saved' | 'waiting' | 'saving' | 'failed' | 'clash';
  /** When this page last saved. Not yet: nothing was changed here. */
  readonly savedAt?: Date;
  readonly error?: unknown;
  /** Somebody else saved the same thing first. What is left here still needs a choice. */
  readonly clash?: {
    readonly by?: string | undefined;
    readonly at?: string | undefined;
    readonly about: readonly Clash[];
  };
};
type Calls = {
  readonly send: (rev: number, content: ScenarioContent) => Promise<Version>;
  /** What the API has now. */
  readonly load: () => Promise<Version>;
  /** Told whenever the API has something new. */
  readonly onSaved: (version: Version) => void;
};
export type Saver = ReturnType<typeof createSaver>;

/** What is left of a clash now that somebody went on writing: "yours" is what stands here, not what stood here. */
function leftOf(clash: Clash, content: ScenarioContent): Clash[] {
  const { path, theirs, yours } = clash;
  const now = pick(content, path);
  if (now === yours) return [clash];
  const isGone = now === undefined && pick(content, path.slice(0, -1)) === undefined;
  return isGone || same(now, theirs) ? [] : [{ path, theirs, yours: now }];
}

/** Keeps one draft saved while somebody writes in it (screen "Studio"). One call at a time, always with everything. */
export function createSaver({ rev, content }: Pick<Version, 'rev' | 'content'>, calls: Calls) {
  let base = { rev, content };
  let state: Saving = { content, at: 'saved' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  let running: Promise<void> | undefined;
  /** Sent, and no answer came. It may have arrived. */
  let unsure: ScenarioContent | undefined;

  const tell = (next: Partial<Saving>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const without = ({ error: _, ...others }: Saving): Saving => others;
  const later = (wait: number) => {
    timer ??= setTimeout(() => {
      timer = undefined;
      void save();
    }, wait);
  };

  async function once(): Promise<void> {
    const sent = state.content;
    state = without(state);
    tell({ at: 'saving' });
    try {
      const saved = await calls.send(base.rev, sent);
      base = { rev: saved.rev, content: sent };
      unsure = undefined;
      calls.onSaved(saved);
      const isAll = state.content === sent;
      tell({ at: isAll ? 'saved' : 'waiting', savedAt: new Date() });
      if (!isAll) later(PAUSE);
    } catch (error) {
      if (codeOf(error) !== 'EDIT_CONFLICT') {
        unsure = sent;
        throw error;
      }
      const now = await calls.load();
      // It was this page that saved first.
      if (unsure && same(unsure, now.content)) base = { rev: now.rev, content: now.content };
      unsure = undefined;
      const { content: both, clashes } = meet(base.content, state.content, now.content);
      base = { rev: now.rev, content: now.content };
      if (clashes.length > 0) return tell({ content: both, at: 'clash', clash: { ...whoWas(error), about: clashes } });
      tell({ content: both });
      await once();
    }
  }
  function left(about: readonly Clash[]) {
    const { clash, ...others } = state;
    if (about.length > 0) return tell({ clash: { ...clash, about } });
    state = { ...others, at: 'waiting' };
    tell({});
    later(PAUSE);
  }
  function save(): Promise<void> {
    if (running) return running;
    clearTimeout(timer);
    timer = undefined;
    if (state.content === base.content || state.at === 'clash') return Promise.resolve();
    running = once()
      .catch((error: unknown) => {
        tell({ at: 'failed', error });
        if (willPass(error) || codeOf(error) === 'RATE_LIMITED') later(ASK_AGAIN);
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }

  return {
    now: () => state,
    listen: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change(next: (content: ScenarioContent) => ScenarioContent) {
      const content = next(state.content);
      if (content === state.content) return;
      const isBusy = state.at === 'saving' || state.at === 'clash';
      tell({ content, at: isBusy ? state.at : 'waiting' });
      if (state.clash) left(state.clash.about.flatMap((one) => leftOf(one, content)));
      else if (!isBusy) later(PAUSE);
    },
    /** After a clash. Once everything is chosen, it goes on saving by itself. */
    choose({ path }: Clash, which: 'theirs' | 'yours') {
      const about = state.clash?.about ?? [];
      const chosen = about.find((one) => one.path === path);
      if (!chosen) return;
      if (which === 'theirs') tell({ content: put(state.content, path, chosen.theirs) });
      left(about.filter((one) => one !== chosen));
      void save();
    },
    /** Saves what is still waiting, and gives whether everything is saved now. */
    async settle(): Promise<boolean> {
      // What was typed while one was on its way needs one more.
      for (let left = 2; left > 0 && state.content !== base.content && state.at !== 'clash'; left--) await save();
      if (state.content === base.content && state.at !== 'saved') tell({ at: 'saved' });
      return state.content === base.content;
    },
    stop: () => {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
