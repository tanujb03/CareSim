'use client';
import { type KeyboardEvent, type PointerEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from './button.tsx';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';
import { MicIcon } from './icons.ts';
import { useReducedMotion } from './motion.ts';
import { TIME } from './tokens.ts';
import { useWords } from './words.tsx';

/** How tall each bar of the wave is when the voice is at its loudest, as a part of the whole. From the design's picture. */
const WAVE = [0.21, 0.37, 0.68, 1, 0.58, 0.89, 0.42, 0.74, 0.32, 0.21];
const QUIET = 0.21;

/** Real loudness, drawn 12 times a second. With reduced motion, one steady bar. */
export function Wave({ loudness }: { loudness: () => number }) {
  const still = useReducedMotion();
  const [level, setLevel] = useState(0);
  const latest = useRef(loudness);
  useEffect(() => {
    latest.current = loudness;
  }, [loudness]);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setLevel(Math.min(1, Math.max(0, latest.current()))), TIME.frame);
    return () => clearInterval(timer);
  }, [still]);
  const bars = still ? [1] : WAVE.map((bar) => Math.max(QUIET, bar * level));
  return (
    <div className={classes('talk-wave', still && 'talk-wave--still')} aria-hidden="true">
      {bars.map((height, i) => (
        <i key={i} style={{ height: `${height * 100}%` }} />
      ))}
    </div>
  );
}

/** Off, on while the button is held, or on until it is pressed again. */
export type Listening = 'off' | 'held' | 'on';

export interface TalkButtonProps {
  control: Control;
  /** The spoken name while it waits. */
  label: string;
  listening: Listening;
  onListening: (next: Listening) => void;
  small?: boolean;
  disabledWhy?: string | undefined;
  /** The element that says why it is off. */
  describedBy?: string | undefined;
}

/** Hold to talk, or press once to keep listening. Space and Enter do the same. */
export function TalkButton(props: TalkButtonProps) {
  const { control, label, listening, onListening, small = false, disabledWhy, describedBy } = props;
  const say = useWords();
  const registered = useControl(control, { label, kind: 'button', value: listening, disabledWhy });
  const pressedAt = useRef<number | null>(null);

  const press = (now: number) => {
    if (listening !== 'off') {
      onListening('off');
      return;
    }
    pressedAt.current = now;
    onListening('held');
  };
  const release = (now: number) => {
    if (pressedAt.current === null) return;
    // Shorter than a hold: it was a press, so listening stays on.
    onListening(now - pressedAt.current < TIME.open ? 'on' : 'off');
    pressedAt.current = null;
  };
  const isPress = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  const name = { off: label, held: say('talk.listening'), on: say('talk.listeningOn') }[listening];

  return (
    <button
      {...registered}
      type="button"
      className={classes('btn talk', small && 'talk--small', listening !== 'off' && 'is-listening')}
      aria-label={name}
      aria-describedby={describedBy}
      disabled={Boolean(disabledWhy)}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0) return;
        // Keeps the button when the thumb slides off it.
        e.currentTarget.setPointerCapture?.(e.pointerId);
        press(e.timeStamp);
      }}
      onPointerUp={(e) => release(e.timeStamp)}
      onPointerCancel={(e) => release(e.timeStamp)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!isPress(e)) return;
        e.preventDefault();
        if (!e.repeat) press(e.timeStamp);
      }}
      onKeyUp={(e) => {
        if (isPress(e)) release(e.timeStamp);
      }}
      onBlur={(e) => release(e.timeStamp)}
      onClick={(e) => {
        // Only a click with no press before it: a screen reader, or the Copilot.
        if (e.detail === 0) onListening(listening === 'off' ? 'on' : 'off');
      }}
    >
      <MicIcon />
    </button>
  );
}

export interface TalkProps {
  controls: { talk: Control; type: Control; pause: Control };
  listening: Listening;
  /** "off" means the person has finished: what was heard may be sent. */
  onListening: (next: Listening) => void;
  loudness: () => number;
  onType: () => void;
  /** Also called while listening goes on. Then stop listening, and send nothing. */
  onBreak: () => void;
  /** Why talking is off, such as no microphone. Typing always stays (INV-19). */
  talkOffWhy?: string | undefined;
}

/** The talk bar: always the lower part of the wall, so a thumb reaches it. */
export function Talk({ controls, listening, onListening, loudness, onType, onBreak, talkOffWhy }: TalkProps) {
  const say = useWords();
  const why = useId();
  return (
    <div className="dado talk-bar">
      {listening === 'off' && <Button control={controls.type} kind="paper" label={say('talk.type')} onClick={onType} />}
      {listening === 'held' && <Wave loudness={loudness} />}
      {listening === 'on' && (
        <div className="talk-goes-on">
          <Wave loudness={loudness} />
          <span className="small">{say('talk.pressAgain')}</span>
        </div>
      )}
      <TalkButton
        control={controls.talk}
        label={say('talk.hold')}
        listening={listening}
        onListening={onListening}
        disabledWhy={talkOffWhy}
        describedBy={talkOffWhy && why}
      />
      {listening === 'held' ? (
        <span className="label talk-words">{say('talk.letGo')}</span>
      ) : (
        <Button
          control={controls.pause}
          kind="paper"
          label={say('talk.break')}
          shortLabel={say('talk.breakShort')}
          onClick={onBreak}
        />
      )}
      {talkOffWhy && (
        <p id={why} className="small soft talk-off">
          {talkOffWhy}
        </p>
      )}
    </div>
  );
}
