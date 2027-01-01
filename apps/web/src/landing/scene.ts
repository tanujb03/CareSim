import type { Scenario } from '@caresim/engine';

/** What stands in scene.gen.ts: scenario 1, as far as the engine and his prepared lines need it. */
export type LandingScene = Omit<Scenario, 'stages' | 'text'> & {
  readonly stages: readonly { readonly id: string; readonly cue: string }[];
  readonly text: Readonly<Record<string, LandingWords>>;
};
type LandingWords = {
  readonly stages: Readonly<Record<string, { readonly cue: string; readonly fallback: readonly string[] }>>;
  /** What he says when something he kept to himself comes out. */
  readonly said: Readonly<Record<string, string>>;
  readonly endings: Readonly<Record<string, string>>;
};
