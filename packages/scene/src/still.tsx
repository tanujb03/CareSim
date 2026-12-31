'use client';
import { TIME, useReducedMotion } from '@caresim/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { wideness } from './camera.ts';
import { isPose } from './cues.ts';
import { PlainWall } from './plain-wall.tsx';
import { type Sits, STEPS, stepOf, takeUp } from './poses.ts';
import { STILLS } from './stills.gen.ts';

/** The first of these pictures that there is. Fewer details first give up his glance, then his pose, never his trust. */
export function stillFor(sits: Sits, warmth: number, wide: boolean, beside = false, whole = false): string | undefined {
  const step = stepOf(warmth);
  const shape = wide ? 'wide' : 'phone';
  const body = ({ body, towel }: Pick<Sits, 'body' | 'towel'>) =>
    body === 'settled' && towel === 'folded' ? 'settled_folded' : body;
  const own = takeUp(STEPS[step] ?? 'wary', undefined, warmth);
  const near = beside ? '-beside' : '';
  const all = [
    ...(sits.head ? [`${body(sits)}--${sits.head}-whole`] : []),
    `${body(sits)}-whole`,
    `${body(own)}-whole`,
  ];
  const names = [
    ...(whole && !wide ? all : []),
    ...(sits.head && !beside ? [`${body(sits)}--${sits.head}`] : []),
    `${body(sits)}${near}`,
    `${body(own)}${near}`,
    body(own),
  ];
  return names.map((n) => `${step + 1}-${n}-${shape}`).find((n) => n in STILLS);
}

/** Try a picture that did not come again after this long, each time twice as long. */
const AGAIN = 2000;
/** So long nothing is said while the very first picture loads. Then the words stand on the wall. */
const PATIENCE = 700;

export interface StillRoomProps {
  /** His trust, from 0 to 1. */
  warmth: number;
  cue?: string | undefined;
  /** You have come down to his level. */
  beside?: boolean | undefined;
  /** The whole room, also on an upright screen. */
  whole?: boolean | undefined;
  /** What to write on the wall while there is no picture at all. */
  words: string;
  lang?: string | undefined;
  /** Is the right picture there? */
  onShown?: (shown: boolean) => void;
}

/**
 * The Low level, and what lies ready under the moving room: a finished picture for each step of trust and each cue, taken
 * from the moving room, with a cross-fade. Only the one that is needed is loaded, and the one before stays until it is
 * there. He remembers where the towel is, as the moving one does.
 */
export function StillRoom({ warmth, cue, beside = false, whole = false, words, lang, onShown }: StillRoomProps) {
  const quick = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState<boolean>();
  useEffect(() => {
    const frame = box.current;
    if (!frame) return;
    const look = () => setWide(wideness(frame.clientWidth || 1, frame.clientHeight || 1) > 0.5);
    look();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(look);
    watch.observe(frame);
    return () => watch.disconnect();
  }, []);

  // How he sits follows from how he sat before. With a cue that is no pose, he stays as he is.
  const step = stepOf(warmth);
  const [sits, setSits] = useState(() => ({ cue, step, now: takeUp(poseOf(cue, step), undefined, warmth) }));
  if (sits.cue !== cue || (cue === undefined && sits.step !== step)) {
    const stays = cue !== undefined && !isPose(cue);
    setSits({ cue, step, now: stays ? sits.now : takeUp(poseOf(cue, step), sits.now, warmth) });
  }
  const wanted = wide === undefined ? undefined : stillFor(sits.now, warmth, wide, beside, whole);

  /** The picture that is seen, and how often the wanted one has failed to come. */
  const [shown, setShown] = useState<string>();
  const [failed, setFailed] = useState({ name: '', times: 0 });
  const times = failed.name === wanted ? failed.times : 0;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PATIENCE);
    return () => clearTimeout(timer);
  }, []);

  const tell = useRef(onShown);
  tell.current = onShown;
  const there = wanted !== undefined && shown === wanted;
  useEffect(() => tell.current?.(there), [there]);

  // The new picture is laid over the one before, and fades in once it has come.
  const [below, setBelow] = useState<string>();
  const arrived = (name: string) => {
    if (name !== wanted || shown === name) return;
    setBelow(shown);
    setShown(name);
  };
  // Back to the one just before: it is there already, and will not say again that it has come.
  if (wanted !== undefined && wanted === below) arrived(wanted);
  // Not a transition in CSS: for people who asked for less movement those are switched off, and a hard cut is no fade.
  useLayoutEffect(() => {
    if (!shown || !below) return;
    box.current
      ?.querySelector(`[data-still="${shown}"]`)
      ?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: quick ? TIME.open : TIME.mood, easing: 'ease-in-out' });
  }, [shown, below, quick]);
  const layers = [...new Set([below, shown, wanted])].filter((name) => name !== undefined);

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {!shown && <PlainWall warmth={warmth} {...((waited || times > 0) && { words, lang })} />}
      {layers.map((name) => (
        <Picture
          // A picture that failed is asked for anew. One that has come stays the same, so that its fade is not cut short.
          key={`${name} ${failed.name === name ? failed.times : 0}`}
          name={name}
          seen={name === shown || name === below}
          onCome={arrived}
          onFail={() => {
            const next = times + 1;
            setTimeout(() => setFailed({ name, times: next }), AGAIN * 2 ** Math.min(times, 4));
            if (times === 0) setWaited(true);
          }}
        />
      ))}
    </div>
  );
}

const poseOf = (cue: string | undefined, step: number) => (cue && isPose(cue) ? cue : (STEPS[step] ?? 'wary'));

interface PictureProps {
  name: string;
  seen: boolean;
  onCome: (name: string) => void;
  onFail: () => void;
}
function Picture({ name, seen, onCome, onFail }: PictureProps) {
  return (
    <img
      src={STILLS[name]}
      alt=""
      data-still={name}
      onLoad={() => onCome(name)}
      onError={onFail}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        // On a screen of another shape the lowest part goes first, never his head.
        objectPosition: '50% 8%',
        opacity: seen ? 1 : 0,
      }}
    />
  );
}
