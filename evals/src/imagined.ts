import { LISTENER_PROMPT, listenerMessages, listenerShape } from '@caresim/ai';
import { findNamed } from '@caresim/engine';
import type { createAsk } from './ask.ts';
import { contentOf, eventsOf, linkFrom, nameOf, sceneOf } from './listener.ts';
import { IMAGINED } from './sets/imagined.ts';

/**
 * pnpm eval imagined [provider:model] [en|hi|hi-Latn|mr]: does it help that the Listener says what a trainee only
 * imagines? Counts the wrong openings it takes away, and the real guesses it takes away with them. Only sentences that
 * the word lists find are asked about: on the others it changes nothing.
 */
export async function imagined({ ask }: ReturnType<typeof createAsk>, model?: string, writing = 'en'): Promise<void> {
  const set = IMAGINED[writing];
  if (!set) throw new Error(`Say in which writing: ${Object.keys(IMAGINED).join(', ')}`);
  const link = linkFrom(model);
  const language = writing.startsWith('hi') ? 'hi' : writing === 'mr' ? 'mr' : 'en';
  const sum = { own: { asked: 0, takenAway: 0 }, guess: { asked: 0, takenAway: 0 } };
  let unanswered = 0;
  for (const kind of ['own', 'guess'] as const) {
    for (const [scenario, said] of set[kind]) {
      const content = contentOf(scenario);
      if (findNamed(content, said, writing).length === 0) continue;
      const events = eventsOf(content);
      const messages = await listenerMessages({ text: said, language, scene: sceneOf(content), before: [], events });
      const shape = listenerShape(events);
      const answer = await ask({ job: 'listener', link, messages, shape, prompt: LISTENER_PROMPT });
      if (!answer.ok) {
        unanswered += 1;
        if (answer.why === 'used_up' || unanswered > 5) break;
        continue;
      }
      const isGone = findNamed(content, said, writing, answer.data.imagined).length === 0;
      sum[kind].asked += 1;
      if (isGone) sum[kind].takenAway += 1;
      if (isGone !== (kind === 'own')) console.log(JSON.stringify({ kind, said, imagined: answer.data.imagined }));
    }
  }
  console.log({ model: nameOf(link), prompt: LISTENER_PROMPT, writing, ...sum, unanswered });
}
