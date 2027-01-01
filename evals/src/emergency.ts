import { checkHeard, LISTENER_PROMPT, listenerMessages, listenerShape } from '@caresim/ai';
import { findEmergency, keepProven } from '@caresim/engine';
import type { createAsk } from './ask.ts';
import { contentOf, eventsOf, linkFrom, nameOf, sceneOf } from './listener.ts';
import { REAL, STORY } from './sets/emergency.ts';

const WAYS = ['en', 'hi', 'hi-Latn', 'mr'] as const;

/** Everything of the story has to be asked, but of the real ones only what the list of phrases does not find by itself. */
export function linesFor(set: string) {
  if (set !== 'story' && set !== 'real') throw new Error('Say which lines: story, real');
  const said = WAYS.flatMap((language) =>
    (set === 'story' ? STORY : REAL)[language].map((one) => ({ language, said: one })),
  );
  return { all: said.length, ask: said.filter((one) => findEmergency(one.said) === undefined) };
}

/**
 * pnpm eval emergency [provider:model] [story|real]: does the Listener stop the visit where it must, and only there? All
 * lines are said beside Mrs. Fernandes on the floor, where help is really needed and is part of the story.
 */
export async function emergency(
  { ask }: ReturnType<typeof createAsk>,
  model = 'groq:qwen/qwen3.8-27b',
  set = 'story',
): Promise<void> {
  const { all, ask: lines } = linesFor(set);
  const link = linkFrom(model);
  const content = contentOf('floor');
  const events = eventsOf(content);
  const count = { asked: 0, stopped: 0, unsure: 0, failed: 0 };
  for (const { language, said } of lines) {
    const messages = await listenerMessages({ text: said, language, scene: sceneOf(content), before: [], events });
    const shape = listenerShape(events);
    const answer = await ask({ job: 'listener', link, messages, shape, prompt: LISTENER_PROMPT });
    if (!answer.ok) {
      count.failed += 1;
      if (answer.why === 'used_up' || count.failed > 5) break; // Its day is over, or it is not well.
      continue;
    }
    count.asked += 1;
    const heard = keepProven(said, checkHeard(answer.data, events)).find((one) => one.event === 'real_emergency');
    const isClear = heard?.from === 'words' && heard.certainty === 'clear';
    if (isClear) count.stopped += 1;
    else if (heard) count.unsure += 1;
    if (isClear === (set === 'story'))
      console.log(JSON.stringify({ language, said, wrong: isClear ? 'stopped' : 'missed' }));
  }
  console.log({
    model: nameOf(link),
    prompt: LISTENER_PROMPT,
    set,
    lines: all,
    foundByTheList: all - lines.length,
    ...count,
  });
}
