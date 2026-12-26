'use client';
import { Sparrow, SparrowNote } from '@caresim/ui';
import { useSyncExternalStore } from 'react';
import type { Hand } from './hand.ts';

const nothing = () => undefined;

/** The Copilot's sparrow, over the page it is working on. */
export function SparrowOnPage({ hand }: { hand: Hand }) {
  const { flight } = hand;
  const bird = useSyncExternalStore(flight.onChange, flight.now, nothing);
  const doing = useSyncExternalStore(hand.onDoing, hand.doing, nothing);
  return (
    <div className="sparrow-page">
      {bird && <Sparrow {...bird} />}
      <SparrowNote at={doing === 'waiting' ? bird?.at : undefined} about={hand.waitsFor()} />
    </div>
  );
}
