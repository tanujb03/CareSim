import { fileURLToPath } from 'node:url';
import { createAsk } from './ask.ts';
import { debrief } from './debrief.ts';
import { emergency } from './emergency.ts';
import { format } from './format.ts';
import { imagined } from './imagined.ts';
import { listener } from './listener.ts';
import { patient } from './patient.ts';

// pnpm eval <job> [provider:model] [set]. Asks real services with real keys and few free calls a day, so only when a chapter says so.
const JOBS = { debrief, emergency, format, imagined, listener, patient };

const job = process.argv[2] ?? '';
if (!Object.hasOwn(JOBS, job)) {
  console.error(`Name a job: pnpm eval <job>. There are: ${Object.keys(JOBS).join(', ')}.`);
  process.exit(1);
}
const folder = process.env.EVAL_ANSWERS ?? fileURLToPath(new URL('../../private/answers', import.meta.url));
// Groq allows 100 for each model. Gemini does not print its number, so this is only a stop for our own mistakes.
await JOBS[job as keyof typeof JOBS](
  createAsk({ folder, limits: { groq: 100, gemini: 200 }, pace: { groq: 20_000, gemini: 4500 } }),
  ...process.argv.slice(3),
);
