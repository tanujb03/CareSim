'use client';
import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { type Control, useControl } from './controls.tsx';
import { useWords } from './words.tsx';

/** Trust rose, no change, trust fell, safety concern. */
export type Flower = 'bloom' | 'half' | 'droop' | 'knot';

export interface GarlandProps {
  /** One flower for each turn, from turn 1. */
  flowers: Flower[];
  /** What this garland is, in words. */
  label: string;
  /** The turn that is open below it. */
  open?: number | undefined;
  /** The turn that the page speaks about, while none is open. */
  marked?: number | undefined;
  /** The turn to scroll to, without a mark. */
  near?: number | undefined;
  /** For the flowers together: each adds its turn number. Without it they are only looked at. */
  press?: { control: Control; onOpen: (turn: number) => void } | undefined;
  /** The path not taken. */
  pale?: boolean;
  /** The thread draws itself, once, when the debrief opens. */
  drawing?: boolean;
}

// The drawing below is in the units of the design's picture: 50 wide for each flower, 30 free at both ends.
const STEP = 50;
const ENDS = 30;
const MIDDLE = 27;

/** How far a flower hangs below the ends of the thread. */
function hang(turn: number, count: number): number {
  const t = (turn + 0.5) / count;
  return Math.round(4 * t * (1 - t) * Math.min(26, 3 * count));
}

/** Left and right go along the garland. Tab does too. */
function walk(event: KeyboardEvent<HTMLOListElement>) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (step === undefined) return;
  const all = [...event.currentTarget.querySelectorAll('button')];
  const next = all[all.findIndex((one) => one.matches(':focus')) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

export function Garland({ flowers, label, open, marked, near, press, pale = false, drawing = false }: GarlandProps) {
  const here = open ?? marked;
  const seen = here ?? near;
  const box = useRef<HTMLDivElement>(null);
  // Only the garland moves, never the page.
  useEffect(() => {
    const flower = seen === undefined ? undefined : box.current?.querySelectorAll('li')[seen - 1];
    if (!box.current || !flower) return;
    const [outer, inner] = [box.current.getBoundingClientRect(), flower.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right)
      box.current.scrollLeft += inner.left + inner.width / 2 - outer.left - outer.width / 2;
  }, [seen]);
  const width = flowers.length * STEP + 2 * ENDS;
  const points = flowers.map((_, i) => `L${ENDS + STEP * (i + 0.5)} ${hang(i, flowers.length) + MIDDLE}`);
  return (
    <div className="garland-scroll" ref={box}>
      <div className={pale ? 'garland garland--pale' : 'garland'} style={{ '--turns': flowers.length }}>
        <svg className="thread" aria-hidden="true">
          <path
            className={drawing ? 'is-drawing' : undefined}
            pathLength={1}
            d={`M0 2 ${points.join(' ')} L${width} 2`}
          />
        </svg>
        <ol aria-label={label} onKeyDown={press && walk}>
          {flowers.map((flower, i) => (
            <Turn
              key={i}
              turn={i + 1}
              flower={flower}
              hang={hang(i, flowers.length)}
              isHere={here === i + 1}
              isOpen={open === i + 1}
              press={press}
            />
          ))}
        </ol>
      </div>
    </div>
  );
}

interface TurnProps {
  turn: number;
  flower: Flower;
  hang: number;
  isHere: boolean;
  isOpen: boolean;
  press: GarlandProps['press'];
}

function Turn({ turn, flower, hang, isHere, isOpen, press }: TurnProps) {
  const label = useWords()(`garland.${flower}`, { turn });
  const picture = <span className={`clay flower flower--${flower}`} />;
  return (
    <li data-kind={flower} className={isHere ? 'is-open' : undefined} style={{ marginTop: hang }}>
      {press ? (
        <Press turn={turn} label={label} isOpen={isOpen} press={press}>
          {picture}
        </Press>
      ) : (
        <span className="look" role="img" aria-label={label}>
          {picture}
        </span>
      )}
      <span className="n" aria-hidden="true">
        {turn}
      </span>
    </li>
  );
}

type PressProps = Pick<TurnProps, 'turn' | 'isOpen'> & {
  label: string;
  press: NonNullable<TurnProps['press']>;
  children: ReactNode;
};
function Press({ turn, label, isOpen, press: { control, onOpen }, children }: PressProps) {
  const registered = useControl({ ...control, id: `${control.id}.${turn}` }, { label, kind: 'list item' });
  return (
    <button {...registered} type="button" aria-label={label} aria-expanded={isOpen} onClick={() => onOpen(turn)}>
      {children}
    </button>
  );
}

interface Thread {
  /** "What happened", "What could have". */
  label: string;
  flowers: Flower[];
  /** With the engine's real numbers. */
  children: ReactNode;
}
export interface PathNotTakenProps {
  yours: Thread;
  better: Thread;
  /** The turn that changed. */
  turn: number;
}

/** The same moment, with the better choice. The two threads draw together, then part. */
export function PathNotTaken({ yours, better, turn }: PathNotTakenProps) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [first, second] = box.current?.querySelectorAll<HTMLElement>('.garland') ?? [];
    if (!first || !second) return;
    const apart = second.getBoundingClientRect().top - first.getBoundingClientRect().top;
    second.style.setProperty('--apart', `${-apart}px`);
  }, []);
  return (
    <div className="path-not-taken" ref={box}>
      <p className="label soft">{yours.label}</p>
      <Garland flowers={yours.flowers} label={yours.label} marked={turn} drawing />
      <p className="body">{yours.children}</p>
      <p className="label soft">{better.label}</p>
      <Garland flowers={better.flowers} label={better.label} near={turn} drawing pale />
      <p className="body">{better.children}</p>
    </div>
  );
}

/** We looked at every turn, and nothing would have been better. */
export function NoBetterPath() {
  return (
    <p className="body">
      <span className="better">{useWords()('path.none')}</span>
    </p>
  );
}
