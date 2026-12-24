'use client';
import { type Control, useControl } from './controls.tsx';
import { useWords } from './words.tsx';

/** Trust rose, no change, trust fell, safety concern. */
export type Flower = 'bloom' | 'half' | 'droop' | 'knot';

export interface GarlandProps {
  /** One flower for each turn, from turn 1. */
  flowers: Flower[];
  /** For the flowers together: each adds its turn number. */
  control: Control;
  /** What this garland is, in words. */
  label: string;
  /** The turn that is open below it. */
  open?: number | undefined;
  onOpen: (turn: number) => void;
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

export function Garland({ flowers, control, label, open, onOpen, pale = false, drawing = false }: GarlandProps) {
  const width = flowers.length * STEP + 2 * ENDS;
  const points = flowers.map((_, i) => `L${ENDS + STEP * (i + 0.5)} ${hang(i, flowers.length) + MIDDLE}`);
  return (
    <div className="garland-scroll">
      <div className={pale ? 'garland garland--pale' : 'garland'} style={{ '--turns': flowers.length }}>
        <svg className="thread" aria-hidden="true">
          <path
            className={drawing ? 'is-drawing' : undefined}
            pathLength={1}
            d={`M0 2 ${points.join(' ')} L${width} 2`}
          />
        </svg>
        <ol aria-label={label}>
          {flowers.map((flower, i) => (
            <Turn
              key={i}
              turn={i + 1}
              flower={flower}
              control={control}
              hang={hang(i, flowers.length)}
              open={open === undefined ? undefined : open === i + 1}
              onOpen={onOpen}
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
  control: Control;
  hang: number;
  open: boolean | undefined;
  onOpen: (turn: number) => void;
}

function Turn({ turn, flower, control, hang, open, onOpen }: TurnProps) {
  const label = useWords()(`garland.${flower}`, { turn });
  const registered = useControl({ ...control, id: `${control.id}.${turn}` }, { label, kind: 'list item' });
  return (
    <li data-kind={flower} className={open ? 'is-open' : undefined} style={{ marginTop: hang }}>
      <button {...registered} type="button" aria-label={label} aria-expanded={open} onClick={() => onOpen(turn)}>
        <span className={`clay flower flower--${flower}`} />
      </button>
      <span className="n" aria-hidden="true">
        {turn}
      </span>
    </li>
  );
}

export interface PathNotTakenProps {
  yours: Flower[];
  better: Flower[];
  /** What was different: "If you had asked permission". */
  betterLabel: string;
  /** With the engine's real numbers. */
  sentence: string;
  /** The turn that changed. */
  turn: number;
  controls: { yours: Control; better: Control };
  onOpen: (path: 'yours' | 'better', turn: number) => void;
}

/** The same moment, with the better choice. */
export function PathNotTaken({ yours, better, betterLabel, sentence, turn, controls, onOpen }: PathNotTakenProps) {
  const label = useWords()('path.yours');
  return (
    <div className="path-not-taken">
      <p className="label">{label}</p>
      <Garland flowers={yours} control={controls.yours} label={label} open={turn} onOpen={(t) => onOpen('yours', t)} />
      <p className="label">{betterLabel}</p>
      <Garland
        flowers={better}
        control={controls.better}
        label={betterLabel}
        onOpen={(t) => onOpen('better', t)}
        pale
      />
      <p className="body">{sentence}</p>
    </div>
  );
}

/** We looked at every turn, and nothing would have been better. */
export function NoBetterPath() {
  return <p className="body">{useWords()('path.none')}</p>;
}
