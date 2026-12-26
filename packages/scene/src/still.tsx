'use client';
import { TIME, useReducedMotion } from '@caresim/ui';
import { useEffect, useRef, useState } from 'react';
import { wideness } from './camera.ts';
import { isPose } from './cues.ts';
import { STEPS, stepOf } from './poses.ts';
import { STILLS } from './stills.gen.ts';

/** The name of the picture for this much trust and this pose. Where there is none, his trust alone says how he sits. */
export function stillFor(warmth: number, cue: string | undefined, wide: boolean): string {
  const step = stepOf(warmth);
  const shape = wide ? 'wide' : 'phone';
  const name = `${step + 1}-${cue}-${shape}`;
  return name in STILLS ? name : `${step + 1}-${STEPS[step]}-${shape}`;
}

export interface StillRoomProps {
  /** His trust, from 0 to 1. */
  warmth: number;
  cue?: string | undefined;
  /** You have come down to his level: the picture comes nearer. */
  beside?: boolean | undefined;
  /** Is the right picture there? The first time, and each time another one was needed. */
  onShown?: (shown: boolean) => void;
}

/**
 * The Low level: a finished picture for each step of trust and each cue, taken from the moving room, with a cross-fade.
 * Only the one that is needed is loaded. What it shows is said by the room around it.
 */
export function StillRoom({ warmth, cue, beside = false, onShown }: StillRoomProps) {
  const quick = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState<boolean>();
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const look = () => setWide(wideness(box.clientWidth || 1, box.clientHeight || 1) > 0.5);
    look();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(look);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  // With a cue it does not know, he stays as he is.
  const known = useRef<string>(undefined);
  if (cue === undefined || isPose(cue)) known.current = cue;
  const wanted = wide === undefined ? undefined : stillFor(warmth, known.current, wide);

  const [shown, setShown] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const there = wanted !== undefined && (loaded === wanted || shown === wanted);
  const tell = useRef(onShown);
  tell.current = onShown;
  useEffect(() => tell.current?.(there), [there]);
  useEffect(() => {
    if (!wanted || loaded !== wanted || shown === wanted) return;
    const timer = setTimeout(() => setShown(wanted), quick ? TIME.quick : TIME.mood);
    return () => clearTimeout(timer);
  }, [loaded, wanted, shown, quick]);

  return (
    <div
      ref={frame}
      data-beside={beside}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        // Towards his face. For less movement it is simply there.
        transform: beside ? 'scale(1.22)' : 'none',
        transformOrigin: wide ? '47% 38%' : '45% 30%',
        transition: quick ? 'none' : 'transform var(--time-mood) var(--ease-door)',
      }}
    >
      {[...new Set([shown, wanted])].map(
        (name) =>
          name && (
            <img
              key={name}
              src={STILLS[name]}
              alt=""
              data-still={name}
              onLoad={() => setLoaded(name)}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: name === shown || loaded === name ? 1 : 0,
                // The first picture is simply there. The next ones come slowly, like the light.
                transition: shown ? `opacity var(${quick ? '--time-quick' : '--time-mood'})` : 'none',
              }}
            />
          ),
      )}
    </div>
  );
}
