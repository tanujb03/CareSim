'use client';
import { Sparrow, SparrowNote } from '@caresim/ui';
import { useSyncExternalStore } from 'react';
import type { Hand } from './hand.ts';
import { noteSpot } from './spot.ts';

const nothing = () => undefined;

/** The Copilot's sparrow, over the page it is working on. */
export function SparrowOnPage({ hand }: { hand: Hand }) {
  const { flight } = hand;
  const bird = useSyncExternalStore(flight.onChange, flight.now, nothing);
  const doing = useSyncExternalStore(hand.onDoing, hand.doing, nothing);
  const isDrawn = bird !== undefined && !bird.away;
  const asked = doing === 'waiting' && isDrawn ? hand.waitsFor() : undefined;
  return (
    <div className="sparrow-page">
      {isDrawn && <Sparrow {...bird} />}
      <SparrowNote
        about={asked?.label}
        place={(size) =>
          asked && bird
            ? noteSpot(asked.element, { ...bird.at, turned: bird.turned ?? false }, size)
            : { x: 0, y: 0, names: false }
        }
      />
    </div>
  );
}
