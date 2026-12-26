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
  const asked = doing === 'waiting' && bird ? hand.waitsFor() : undefined;
  return (
    <div className="sparrow-page">
      {bird && <Sparrow {...bird} />}
      <SparrowNote
        about={asked?.label}
        place={(size) => (asked && bird ? noteSpot(asked.element, bird.at, size) : { x: 0, y: 0 })}
      />
    </div>
  );
}
