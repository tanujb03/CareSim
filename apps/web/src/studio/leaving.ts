'use client';
import type { Me, Version } from '@caresim/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Saver } from './saver.ts';

/** What could not be saved when its page closed, such as by the browser's "Back". It is there again when they return. */
const left = new Map<string, Saver>();
const nameOf = (me: Me, { id }: Version) => `${me.active?.id} ${id}`;

/** The saver of this page, or the one that still holds words from last time. */
export function useKept(me: Me, version: Version, make: () => Saver): Saver {
  const name = nameOf(me, version);
  const [saver] = useState(() => left.get(name) ?? make());
  useEffect(() => {
    left.delete(name);
    return () => {
      left.set(name, saver);
      void saver.settle().then((isSaved) => isSaved && left.get(name) === saver && left.delete(name));
    };
  }, [name, saver]);
  return saver;
}

const UNSAVED = 'studio-unsaved';
/** On what says why something is not saved. */
export const unsavedMarks = { id: UNSAVED, tabIndex: -1 } as const;

/** A link to another part of the studio waits for a save this long at most. */
const AT_MOST = 1000;

/**
 * A link out of the studio waits until everything is saved. If it cannot be, because somebody else wrote the same, the
 * page stays and shows that. Whoever has read that saving fails, and presses again, may go.
 *
 * Between the parts of the studio nothing is lost, because all of them show what stands here. But when its server was
 * restarted, or the connection breaks, Next.js opens the other part as a new page, and that would cut a save off. So such a
 * link waits a moment too, and then goes in any case.
 */
export function useLeaving(saver: Saver, inside: string) {
  const router = useRouter();
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      const isPlain = event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
      if (!link?.href || link.target || link.origin !== location.origin || !isPlain) return;
      const { at } = saver.now();
      if (at === 'saved') return;
      event.preventDefault();
      event.stopPropagation();
      const to = `${link.pathname}${link.search}`;
      if (link.pathname.startsWith(inside)) {
        const enough = new Promise((done) => setTimeout(done, AT_MOST));
        return void Promise.race([saver.settle(), enough]).then(() => router.push(to));
      }
      void saver.settle().then((isSaved) => {
        if (isSaved || (at === 'failed' && saver.now().at === 'failed')) return router.push(to);
        requestAnimationFrame(() => document.getElementById(UNSAVED)?.focus());
      });
    };
    // Before the link itself hears of it.
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [saver, inside, router]);
}
