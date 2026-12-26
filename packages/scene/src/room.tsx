'use client';
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { RoomSound } from './hear.ts';
import type { Load, Room3DProps } from './room-3d.tsx';
import { StillRoom, type StillRoomProps } from './still.tsx';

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

export interface RoomProps extends Omit<Room3DProps, 'onLost'>, StillRoomProps {
  /** Can the room be heard? Only turn it on after a press: a browser plays nothing before. It works without 3D too. */
  sound?: boolean;
  /** What his body does now, in the words of the scenario, for people who cannot see it. Beside the still pictures. */
  describe: StillRoomProps['describe'] & { now: string };
  /** "still" never loads 3D. "moving" shows 3D when the device can, and the still picture when it cannot. */
  level: 'moving' | 'still';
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

/** Mr. Joshi's room. The still picture is there first, and stays whenever 3D is missing, slow to load or broken. */
export function Room({ level, warmth, describe, onReady, sound = false, ...rest }: RoomProps) {
  const { speaking = false } = rest;
  useSound(sound, warmth, speaking);
  const [able, setAble] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    setAble(level === 'moving' && has3D());
  }, [level]);
  const giveUp = () => {
    setAble(false);
    setReady(false);
  };
  const live = level === 'moving' && able;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} data-room={live && ready ? 'moving' : 'still'}>
      {live && ready ? (
        <div role="img" aria-label={describe.now} style={{ position: 'absolute', inset: 0 }} />
      ) : (
        <StillRoom warmth={warmth} describe={describe} />
      )}
      {live && (
        <OrStill onFail={giveUp}>
          <Suspense fallback={null}>
            <Room3D
              {...rest}
              warmth={warmth}
              onLost={giveUp}
              onReady={() => {
                setReady(true);
                onReady?.();
              }}
            />
          </Suspense>
        </OrStill>
      )}
    </div>
  );
}
