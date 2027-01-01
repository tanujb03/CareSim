'use client';
import {
  type ComponentType,
  type FormEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';
import {
  CheckIcon,
  CircleIcon,
  HandIcon,
  Maximize2Icon,
  MinusIcon,
  MousePointerClickIcon,
  SquareIcon,
  XIcon,
} from './icons.ts';
import { WAIT } from './measures/tokens.ts';
import { useReducedMotion } from './motion.ts';
import { type Listening, TalkButton, Wave } from './talk.tsx';
import { TIME } from './tokens.ts';
import { useWords } from './words.tsx';

export type StepState = 'done' | 'now' | 'later' | 'stop';

export interface CopilotStep {
  state: StepState;
  text: string;
}

const STEP_ICONS: Record<StepState, ComponentType> = {
  done: CheckIcon,
  now: MousePointerClickIcon,
  later: CircleIcon,
  // Stopped for a person: they must press this themselves.
  stop: HandIcon,
};

function HeadButton(props: { control: Control; label: string; icon: ComponentType; onClick: () => void }) {
  const { control, label, icon: Icon, onClick } = props;
  const registered = useControl(control, { label, kind: 'button' });
  return (
    <button {...registered} type="button" aria-label={label} onClick={onClick}>
      <Icon />
    </button>
  );
}

export interface CopilotPanelProps {
  controls: { shrink: Control; close: Control; message: Control; talk: Control };
  /** What the person asked for. */
  asked?: string;
  steps: CopilotStep[];
  /** An answer, or a question with its buttons. */
  children?: ReactNode;
  /** Why it is away: an independent visit is open. It then says only this. */
  awayWhy?: string | undefined;
  listening: Listening;
  loudness: () => number;
  onListening: (next: Listening) => void;
  onSend: (message: string) => void;
  onShrink: () => void;
  onClose: () => void;
}

export function CopilotPanel(props: CopilotPanelProps) {
  const { controls, asked, steps, children, awayWhy, listening, loudness } = props;
  const { onListening, onSend, onShrink, onClose } = props;
  const say = useWords();
  const [message, setMessage] = useState('');
  const name = say('copilot.message');
  const registered = useControl(controls.message, { label: name, kind: 'text', value: message });
  const send = (e: FormEvent) => {
    e.preventDefault();
    const words = message.trim();
    if (!words) return;
    onSend(words);
    setMessage('');
  };
  return (
    <section className="copilot work" aria-label={say('copilot.name')}>
      <header>
        <span className="clay sparrow-hello" />
        <span className="grow">{say('copilot.name')}</span>
        <HeadButton control={controls.shrink} label={say('copilot.shrink')} icon={MinusIcon} onClick={onShrink} />
        <HeadButton control={controls.close} label={say('copilot.close')} icon={XIcon} onClick={onClose} />
      </header>
      <div className="talkback">
        {asked && <p className="asked">{asked}</p>}
        {awayWhy && <p>{awayWhy}</p>}
        {/* Here from the start, so that a screen reader hears each step arrive. */}
        <ol className="steps" aria-live="polite">
          {steps.map(({ state, text }, i) => {
            const Icon = STEP_ICONS[state];
            return (
              <li key={i} className={state} aria-current={state === 'now' ? 'step' : undefined}>
                <Icon />
                <span>{text}</span>
              </li>
            );
          })}
        </ol>
        {listening !== 'off' && (
          <div className="copilot-hears">
            <Wave loudness={loudness} />
            <span>{say(listening === 'held' ? 'talk.letGo' : 'talk.pressAgain')}</span>
          </div>
        )}
        {children}
      </div>
      {!awayWhy && (
        <form onSubmit={send}>
          <input
            {...registered}
            aria-label={name}
            placeholder={say('copilot.sayOrType')}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <TalkButton
            control={controls.talk}
            label={say('copilot.hold')}
            listening={listening}
            onListening={onListening}
            small
          />
        </form>
      )}
    </section>
  );
}

export interface CopilotBarProps {
  controls: { stop: Control; open: Control };
  /** The current step. */
  step: string;
  onStop: () => void;
  onOpen: () => void;
}

/** Shrunk: a bar with the current step and Stop. */
export function CopilotBar({ controls, step, onStop, onOpen }: CopilotBarProps) {
  const say = useWords();
  return (
    <section className="copilot work" aria-label={say('copilot.name')}>
      <header>
        <span className="clay sparrow-hello" />
        <span className="grow" role="status">
          {step}
        </span>
        <HeadButton control={controls.stop} label={say('copilot.stop')} icon={SquareIcon} onClick={onStop} />
        <HeadButton control={controls.open} label={say('copilot.open')} icon={Maximize2Icon} onClick={onOpen} />
      </header>
    </section>
  );
}

export interface CopilotPerchProps {
  control: Control;
  /** At the foot of the side band on laptops, on the wall line of the lower bar on phones. */
  at: 'side' | 'bar';
  /** Why it sleeps: an independent visit is open. Pressed, the panel says so too. */
  asleepWhy?: string | undefined;
  onOpen: () => void;
}

/** The sparrow at rest on the white wall line. Pressed, the panel opens from there. */
export function CopilotPerch({ control, at, asleepWhy, onOpen }: CopilotPerchProps) {
  const say = useWords();
  const label = say('copilot.openPanel');
  const registered = useControl(control, { label, kind: 'button', value: asleepWhy });
  return (
    <button
      {...registered}
      type="button"
      className={at === 'side' ? 'cop' : 'ledge'}
      aria-label={asleepWhy ? `${say('copilot.name')}. ${asleepWhy}` : label}
      onClick={onOpen}
    >
      <span className={asleepWhy ? 'clay sparrow-sleep' : 'clay sparrow-rest'} />
      <span className="ledge-word">{say('copilot.name')}</span>
    </button>
  );
}

/** The point on a control's top edge where the sparrow stands, near its right end. */
export interface Spot {
  x: number;
  y: number;
}

export interface CopilotSparrowProps {
  /** Where to stand, measured from the box around it. */
  at: Spot;
  /** Tap: use the control. Look: a person must press this one, so it stands still and looks down. */
  act: 'tap' | 'look';
  /** After it landed, waited, and tapped or looked. */
  onDone?: () => void;
}

/** The Copilot's visible cursor. It never covers a control's words, and never replaces the person's own cursor. */
export function CopilotSparrow({ at, act, onDone }: CopilotSparrowProps) {
  const still = useReducedMotion();
  const [from, setFrom] = useState(at);
  const [pose, setPose] = useState<SparrowPose>('land');
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const last = useRef(at);

  useEffect(() => {
    const start = last.current;
    last.current = at;
    const far = start.x !== at.x || start.y !== at.y;
    setFrom(start);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, what: () => void) => timers.push(setTimeout(what, ms));
    const flight = far && !still ? TIME.place : 0;
    setPose(flight ? 'fly' : 'land');
    if (flight) later(flight, () => setPose('land'));
    later(flight + WAIT.landed, () => setPose(act));
    later(flight + WAIT.landed + PECK * TIME.frame, () => done.current?.());
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [at.x, at.y, act, still]);

  return <Sparrow from={from} at={at} pose={pose} />;
}

/** How it is drawn at this moment. "land": it stands and looks round. */
export type SparrowPose = 'fly' | 'land' | 'tap' | 'look';
export interface SparrowProps {
  /** Where it came from. */
  from: Spot;
  at: Spot;
  pose: SparrowPose;
  /** The person stopped it: it stays where it is, even in the air. */
  held?: boolean;
  /** It stands left of what it looks at, so it is turned round. */
  turned?: boolean;
  /** With less motion it fades out before it appears at the next place. */
  leaving?: boolean;
  /** Counts the places, so that it fades in at each new one, and not when the page moves under it. */
  landing?: number;
  /** Counts the flights. Without a new number a flight would go on in the middle of the one before. */
  flight?: number;
}

/** The bird alone, for whoever keeps the time: CopilotSparrow above, and the Copilot's hand. */
export function Sparrow(props: SparrowProps) {
  const { from, at, pose, held = false, turned = false, leaving = false } = props;
  const { landing = `${at.x} ${at.y}`, flight = 0 } = props;
  const still = useReducedMotion();
  const bend = { x: (from.x + at.x) / 2, y: Math.min(from.y, at.y) - Math.abs(at.x - from.x) / 8 };
  const path = `M${from.x} ${from.y} Q${bend.x} ${bend.y} ${at.x} ${at.y}`;
  const flying = pose === 'fly';
  // It fades in where it is first seen. After a flight it is there already.
  const hasFlown = useRef(false);
  if (flying) hasFlown.current = true;
  // The pictures look to the left. It never flies tail first, and never turns its tail to what it points at.
  const toTheRight = flying ? at.x > from.x : turned;
  const layer = useRef<HTMLDivElement>(null);
  // CSS alone pauses only with the next picture, and until then it flies on: by up to 27 px on a slow machine. Setting
  // its time ends that wait, so it stops where it is.
  useLayoutEffect(() => {
    if (!held) return;
    for (const one of layer.current?.getAnimations?.({ subtree: true }) ?? []) {
      const { currentTime: now } = one;
      if (one.pending) one.currentTime = now;
    }
  }, [held]);
  return (
    <div
      ref={layer}
      className={classes('sparrow-layer', held && 'is-held', !hasFlown.current && 'is-new')}
      aria-hidden="true"
    >
      {flying && (
        <svg aria-hidden="true">
          <path className="sparrow-trail" pathLength={1} d={path} />
        </svg>
      )}
      <span
        key={still ? landing : `flight ${flight}`}
        className={classes('sparrow', `sparrow--${pose}`, toTheRight && 'sparrow--right', leaving && 'is-leaving')}
        style={flying ? { offsetPath: `path("${path}")` } : { left: at.x, top: at.y }}
      >
        <span className="clay" />
      </span>
    </div>
  );
}

/** The pictures in strip-peck. In the fifth the beak is down. */
export const PECK = 7;
export const BEAK_DOWN = 5;

export interface SparrowNoteProps {
  /** The words on the button, for whoever cannot see where the sparrow stands. Nothing: there is nothing to say. */
  about: string | undefined;
  /** Where its upper left corner goes, once its size is known. "names": it must also show the words on the button. */
  place: (size: { width: number; height: number }) => Spot & { names: boolean };
}

/** What it says near a button that only a person may press. Its place is there from the start, so that a screen reader hears it come. */
export function SparrowNote({ about, place }: SparrowNoteProps) {
  const say = useWords();
  const note = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const shown = note.current;
    if (!shown) return;
    shown.classList.remove('is-naming');
    let at = place(shown.getBoundingClientRect());
    if (at.names) {
      // With the button's words it is larger, so its place is looked for again.
      shown.classList.add('is-naming');
      at = place(shown.getBoundingClientRect());
    }
    shown.style.translate = `${at.x}px ${at.y}px`;
  });
  return (
    <div aria-live="polite">
      {about !== undefined && (
        <p ref={note} className="sparrow-note">
          <span className="sparrow-note-about">{about}. </span>
          {say('copilot.pressYourself')}
        </p>
      )}
    </div>
  );
}
