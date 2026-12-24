'use client';
import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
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
  /** The moving room has one more moment than the two still pictures: he looks up, still holding the towel. */
  describe: StillRoomProps['describe'] & { looksUp: string };
  /** "still" never loads 3D. "moving" shows 3D when the device can, and the still picture when it cannot. */
  level: 'moving' | 'still';
}

/** Mr. Joshi's room. The still picture is there first, and stays whenever 3D is missing, slow to load or broken. */
export function Room({ level, warmth, describe, onReady, ...rest }: RoomProps) {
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
  const words = warmth <= 0.25 ? describe.wary : warmth < 0.625 ? describe.looksUp : describe.trusting;
  const live = level === 'moving' && able;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} data-room={live && ready ? 'moving' : 'still'}>
      {live && ready ? (
        <div role="img" aria-label={words} style={{ position: 'absolute', inset: 0 }} />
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
