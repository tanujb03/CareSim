import type { Link } from '@caresim/ai';
import { z } from 'zod';
import type { createAsk } from './ask.ts';
import { nameOf } from './listener.ts';

/** The models that may answer on a visit, and the two on which prompts are written and mended. */
const MODELS: readonly Link[] = [
  { provider: 'groq', model: 'openai/gpt-oss-20b' },
  { provider: 'groq', model: 'openai/gpt-oss-120b' },
  { provider: 'groq', model: 'qwen/qwen3.8-27b' },
  { provider: 'gemini', model: 'gemini-3.8-flash' },
  { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
];
const Heard = z.strictObject({
  events: z.array(z.strictObject({ event: z.enum(['greeted', 'rushed']), quote: z.string(), confidence: z.number() })),
});

/** pnpm eval format: does each model answer in the shape that is asked for? One short call to each. */
export async function format({ ask, calls }: ReturnType<typeof createAsk>): Promise<void> {
  for (const link of MODELS) {
    const answer = await ask({
      ...{ job: 'listener', link, shape: Heard, prompt: 'format/1' },
      messages: [
        { role: 'system', content: 'Name what the carer does, with the exact words as a quote. Answer in JSON.' },
        { role: 'user', content: 'Good morning! Hurry up, I have no time.' },
      ],
    });
    const { ms, tokens, tried, outcome } = calls.at(-1) ?? {};
    console.log(
      nameOf(link),
      answer.saved ? 'saved' : { outcome, tried, ms, ...tokens },
      answer.ok ? answer.data : answer.why,
    );
  }
}
