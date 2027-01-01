import type { Budget, Completed, Thinking, Thought } from '@caresim/ai';

/** The one job of a run that needs an AI. The real one is `think` of packages/ai. */
export type CopilotMind = (thinking: Thinking, signal: AbortSignal, tries: Budget) => Promise<Completed<Thought>>;

const NOTHING = {
  next: 'cannot',
  why: 'none',
  steps: [],
  words: '',
  choices: [],
  changes: 0,
  plan: [],
} as const satisfies Thought;

/** Never an AI: it gives these thoughts, one after another, and then nothing more. For tests, and until keys are there. */
export function mindFrom(thoughts: readonly Partial<Thought>[]): CopilotMind & { readonly asked: Thinking[] } {
  const asked: Thinking[] = [];
  const mind: CopilotMind = async (thinking) => {
    asked.push(thinking);
    const data = { ...NOTHING, ...thoughts[asked.length - 1] };
    return { ok: true, data, by: { provider: 'groq', model: 'none' } };
  };
  return Object.assign(mind, { asked });
}
/** Nobody to ask. */
export const noMind: CopilotMind = async () => ({ ok: false, why: 'none' });
