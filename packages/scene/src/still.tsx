'use client';
import { useReducedMotion } from '@caresim/ui';

export interface StillRoomProps {
  /** His trust, from 0 to 1. */
  warmth: number;
  /** What each picture shows, in words, for people who cannot see it. */
  describe: { wary: string; trusting: string };
}

const PICTURES = {
  wary: new URL('../assets/stills/wary.webp', import.meta.url).href,
  trusting: new URL('../assets/stills/trusting.webp', import.meta.url).href,
};

/** The room without 3D: one finished picture for each mood, with a cross-fade. The Low quality level. */
export function StillRoom({ warmth, describe }: StillRoomProps) {
  const quick = useReducedMotion();
  const shown = warmth < 0.5 ? 'wary' : 'trusting';
  return (
    <div className="still-room" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {(['wary', 'trusting'] as const).map((mood) => (
        <img
          key={mood}
          src={PICTURES[mood]}
          alt={mood === shown ? describe[mood] : ''}
          aria-hidden={mood !== shown}
          style={{
            position: 'absolute',
            // The same part of the picture as the moving room shows (camera.ts), so nothing jumps when 3D takes over on a
            // phone. Wide screens need the wide pictures: S3-05.3.
            top: '-17%',
            left: '50%',
            height: '118.3%',
            minWidth: '100%',
            maxWidth: 'none',
            transform: 'translateX(-50%)',
            objectFit: 'cover',
            opacity: mood === shown ? 1 : 0,
            transition: `opacity var(${quick ? '--time-quick' : '--time-mood'})`,
          }}
        />
      ))}
    </div>
  );
}
