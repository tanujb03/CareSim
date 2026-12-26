import { RoomTrial } from './trial.tsx';

/**
 * /dev/room: can a phone show Mr. Joshi moving? For developers only, like every page called page.dev.tsx.
 * ?level=still  ?warmth=0.5  ?cue=looks_up  ?seconds=20 (how long the test runs)  ?bare (the room alone, to compare
 * pictures)  ?from=wary&ms=700 (stopped this long after he began to go from one cue to the other)
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { level, warmth, cue, from, ms, seconds, bare } = await searchParams;
  return (
    <RoomTrial
      still={level === 'still'}
      warmth={Math.min(1, Math.max(0, Number(warmth) || 0))}
      cue={cue}
      stop={from === undefined ? undefined : { from, ms: Number(ms) || 0 }}
      seconds={Number(seconds) || 180}
      bare={bare !== undefined}
    />
  );
}
