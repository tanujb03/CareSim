import { RoomTrial } from './trial.tsx';

/**
 * /dev/room: can a phone show Mr. Joshi moving? For developers only, like every page called page.dev.tsx.
 * ?level=still  ?warmth=0.5  ?seconds=20 (how long the test runs)  ?bare (the room alone, to compare pictures)
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { level, warmth, seconds, bare } = await searchParams;
  return (
    <RoomTrial
      still={level === 'still'}
      warmth={Math.min(1, Math.max(0, Number(warmth) || 0))}
      seconds={Number(seconds) || 180}
      bare={bare !== undefined}
    />
  );
}
