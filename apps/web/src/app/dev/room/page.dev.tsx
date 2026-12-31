import { RoomTrial } from './trial.tsx';

/**
 * /dev/room: can a phone show Mr. Joshi moving? For developers only, like every page called page.dev.tsx.
 * ?level=auto, high, medium or low  ?warmth=0.5  ?cue=looks_up  ?seconds=20 (how long the test runs)  ?bare (the room alone, to compare
 * pictures)  ?home=meera&words=... (a home without a room)  ?beside (at his level)  ?whole (the whole room on an upright screen)  ?from=wary&ms=700 (stopped this long after he began to go from one cue to the other)
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { level, home, words, beside, whole, warmth, cue, from, ms, seconds, bare } = await searchParams;
  return (
    <RoomTrial
      level={(['high', 'medium', 'low'] as const).find((l) => l === level) ?? 'auto'}
      home={home}
      words={words}
      beside={beside !== undefined}
      whole={whole !== undefined}
      warmth={Math.min(1, Math.max(0, Number(warmth) || 0))}
      cue={cue}
      stop={from === undefined ? undefined : { from, ms: Number(ms) || 0 }}
      seconds={Number(seconds) || 180}
      bare={bare !== undefined}
    />
  );
}
