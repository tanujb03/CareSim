'use client';
import { TIME } from '@caresim/ui';
import { Component, lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { RoomSound } from './hear.ts';
import { begin, type Choice, isLaptop, Judge, type Level, remember } from './levels.ts';
import { PlainWall } from './plain-wall.tsx';
import type { Load, Room3DProps } from './room-3d.tsx';
import { StillRoom } from './still.tsx';

export type { Load };

// Loaded apart, so nobody pays for 3D who does not see it.
const Room3D = lazy(() => import('./room-3d.tsx'));

/** Can this device draw 3D at all? */
export function has3D(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

class OrStill extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface RoomProps extends Omit<Room3DProps, 'onLost' | 'level' | 'judge' | 'onLevel'> {
  /** The setting "Room quality" in Me. With "auto" the device decides, and is asked again when pictures come slowly. */
  level: Choice;
  /** What his body does now, in the words of the scenario, for people who cannot see it. */
  describe: string;
  /** The language of the words in "describe", if the page around has another one. */
  lang?: string | undefined;
  /** Which home: "scene.room" of the visit. A home without a room of its own yet is a plain wall with the words on it. */
  home?: string | undefined;
  /** Can the room be heard? Only turn it on after a press: a browser plays nothing before. It works without 3D too. */
  sound?: boolean;
  /** The right still picture is there: from now on the room can be seen. */
  onCovered?: () => void;
}

function useSound(on: boolean, warmth: number, speaking: boolean) {
  const room = useRef<RoomSound>(undefined);
  const now = useRef({ warmth, speaking });
  now.current = { warmth, speaking };
  useEffect(() => {
    if (!on || typeof AudioContext === 'undefined') return;
    const audio = new AudioContext();
    const heard = new RoomSound(audio, performance.now(), now.current.warmth);
    heard.hush(now.current.speaking);
    room.current = heard;
    // Nobody wants to hear a room they do not see.
    const look = () => void (document.hidden ? audio.suspend() : audio.resume());
    document.addEventListener('visibilitychange', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      room.current = undefined;
      heard.stop();
      setTimeout(() => void audio.close(), 500);
    };
  }, [on]);
  useEffect(() => room.current?.follow(warmth), [warmth]);
  useEffect(() => room.current?.hush(speaking), [speaking]);
}

/**
 * The room of a visit. The still picture is there first, and stays or comes back whenever 3D is missing, slow or broken.
 * What it shows is always said in the same words, in the same place, so a change of level loses nothing.
 */
export function Room({ home = 'joshi_room', ...props }: RoomProps) {
  if (home !== 'joshi_room')
    return (
      <div data-room="wall" style={{ position: 'absolute', inset: 0 }}>
        <PlainWall warmth={props.warmth} words={props.describe} lang={props.lang} />
      </div>
    );
  return <JoshisRoom {...props} />;
}

function JoshisRoom({
  level: choice,
  describe,
  lang,
  onReady,
  onCovered,
  sound = false,
  ...rest
}: Omit<RoomProps, 'home'>) {
  const { warmth, cue, beside, whole, speaking = false } = rest;
  useSound(sound, warmth, speaking);
  const [level, setLevel] = useState<Level>('low');
  const [judge, setJudge] = useState<Judge>();
  /** Is 3D there at all, has it drawn its first picture, and is the right still picture there under it? */
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    const { level: first, choosing } = begin(choice, choice !== 'low' && has3D());
    setLevel(first);
    setLive(first !== 'low');
    setReady(false);
    // Whoever chose a level keeps it. Only "auto" is watched.
    setJudge(choice === 'auto' && first !== 'low' ? new Judge(first, choosing, isLaptop()) : undefined);
  }, [choice]);

  const cover = useRef(onCovered);
  cover.current = onCovered;
  const shown = useCallback((now: boolean) => {
    setCovered(now);
    if (now) cover.current?.();
  }, []);

  const giveUp = useCallback(() => {
    setLevel('low');
    setLive(false);
    setReady(false);
  }, []);
  const moving = live && ready;
  // The still picture always lies under the moving one, so there is something to see whatever happens to the 3D. When
  // pictures come too slowly, the moving one stays until the right still picture is there, and goes with a short fade.
  const goes = level === 'low' && live && covered;
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!goes) return;
    stage.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: TIME.open, fill: 'forwards' });
    const timer = setTimeout(giveUp, TIME.open);
    return () => clearTimeout(timer);
  }, [goes, giveUp]);
  return (
    <div
      role="img"
      aria-label={describe}
      lang={lang}
      data-room={moving && level !== 'low' ? 'moving' : 'still'}
      data-level={level}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
    >
      <StillRoom warmth={warmth} cue={cue} beside={beside} whole={whole} words={describe} lang={lang} onShown={shown} />
      {live && (
        <OrStill onFail={giveUp}>
          <Suspense fallback={null}>
            <div ref={stage} data-stage style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0 }}>
              <Room3D
                {...rest}
                level={level === 'high' ? 'high' : 'medium'}
                judge={judge}
                onLevel={(next) => {
                  if (next !== 'high') remember(next);
                  setLevel(next);
                }}
                onLost={giveUp}
                onReady={() => {
                  setReady(true);
                  onReady?.();
                }}
              />
            </div>
          </Suspense>
        </OrStill>
      )}
    </div>
  );
}
