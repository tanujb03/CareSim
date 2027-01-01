import { fileURLToPath } from 'node:url';
import { createAsk, usedIn } from './ask.ts';
import { copilot } from './copilot.ts';
import { debrief } from './debrief.ts';
import { emergency } from './emergency.ts';
import { format } from './format.ts';
import { imagined } from './imagined.ts';
import { listener } from './listener.ts';
import { patient } from './patient.ts';

// pnpm eval <job> [provider:model] [set]. Asks real services with real keys and few free calls a day, so only when a chapter says so.
const JOBS = { copilot, debrief, emergency, format, imagined, listener, patient };

const job = process.argv[2] ?? '';
if (!Object.hasOwn(JOBS, job)) {
  console.error(`Name a job: pnpm eval <job>. There are: ${Object.keys(JOBS).join(', ')}.`);
  process.exit(1);
}
const folder = process.env.EVAL_ANSWERS ?? fileURLToPath(new URL('../../private/answers', import.meta.url));
// Groq allows 100 for each model. It gives them back one by one, about every 14 minutes, so whoever has read in its
// headers how many are left may set a higher number for one run. Gemini does not print its number. Both are only a stop
// for our own mistakes.
const groq = Number(process.env.EVAL_LIMIT_GROQ ?? 100);
// A minute has 8,000 tokens, and a call counts with all that its answer may take. The Copilot's may take the most.
const pace = { groq: job === 'copilot' ? 35_000 : 20_000, gemini: 4500, cloudflare: 500 };
// Cloudflare gives 10,000 neurons in a day, which begins at 00:00 UTC, and names them in each answer. So they are what
// counts, and not the calls. Some room is left for whoever else asks there.
const neurons = 9000;
const asking = createAsk({ folder, limits: { groq, gemini: 200, cloudflare: 1000 }, pace, neurons });
await JOBS[job as keyof typeof JOBS](asking, ...process.argv.slice(3));
for (const one of usedIn(asking.calls)) console.log(one);
