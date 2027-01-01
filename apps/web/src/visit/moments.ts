'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** How long until something else happens. */
export const PATIENCE = {
  /** "Over 8 s: he looks down and stays silent." */
  looksDown: 8000,
  /** Then the truth: a person who thinks this long would say something. */
  tellsWhy: 15_000,
  /** Nobody should have to wait longer than this without a choice: "after a minute there is Try again". */
  tryAgain: 60_000,
  /** "An ending reached: the light holds for 2 seconds" (Screens, PracticeTrust). */
  lightHolds: 2000,
  /** Whoever leaves waits no longer than this for the server to know. */
  toLeave: 3000,
  /** So often we look whether it is still quiet. */
  looksAgain: 1000,
} as const;

/** How many of these times have passed since `since` became what it is. Without it: none. */
export function usePassed(since: unknown, times: readonly number[]): number {
  const [passed, setPassed] = useState({ since, count: 0 });
  useEffect(() => {
    if (since === undefined) return;
    const timers = times.map((time, i) => setTimeout(() => setPassed({ since, count: i + 1 }), time));
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [since, times]);
  // What is left of an earlier wait counts for nothing.
  return since !== undefined && passed.since === since ? passed.count : 0;
}

/** 47.5 times the letter size of the browser: 760 px, and more for whoever has made the letters bigger. */
const WIDE = '(min-width: 47.5em) and (min-aspect-ratio: 1/1)';
const listen = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
/** A laptop, or a tablet on its side: there he is seen whole, and the field for typing is always there. */
export const useWide = () =>
  useSyncExternalStore(
    listen,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

/** The part of the page that the keyboard of a phone leaves free. Nothing while it leaves all of it. */
export function useFreeOfKeyboard(): { top: number; height: number } | undefined {
  const [free, setFree] = useState<{ top: number; height: number }>();
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const look = () => {
      // Somebody who makes the page bigger with two fingers sees less of it as well. That is no keyboard.
      const isCovered = Math.abs(view.scale - 1) < 0.01 && view.height < window.innerHeight * 0.85;
      setFree(isCovered ? { top: view.offsetTop, height: view.height } : undefined);
    };
    look();
    view.addEventListener('resize', look);
    view.addEventListener('scroll', look);
    return () => {
      view.removeEventListener('resize', look);
      view.removeEventListener('scroll', look);
    };
  }, []);
  return free;
}

/** Has somebody pressed anything yet? Before that, a browser plays no sound. */
export function useTouched(): boolean {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const touch = () => setTouched(true);
    const events = ['pointerdown', 'keydown'] as const;
    for (const event of events) window.addEventListener(event, touch, { once: true, capture: true });
    return () => {
      for (const event of events) window.removeEventListener(event, touch, { capture: true });
    };
  }, []);
  return touched;
}

/** The page has changed by itself, and has to be said to somebody who cannot see it. */
export function useFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return heading;
}
