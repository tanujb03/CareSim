// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Room } from './room.tsx';

const describe = { wary: 'He looks away.', now: 'He looks up.', trusting: 'He looks at you.' };
const { start, room3D } = vi.hoisted(() => ({ start: vi.fn(), room3D: { breaks: false } }));
vi.mock('./room-3d.tsx', () => ({
  default: ({ onReady, onLost }: { onReady: () => void; onLost: () => void }) => {
    start();
    if (room3D.breaks) throw new Error('3D broke');
    return (
      <>
        <button type="button" onClick={onReady}>
          ready
        </button>
        <button type="button" onClick={onLost}>
          lost
        </button>
      </>
    );
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  start.mockClear();
  room3D.breaks = false;
});
const canDraw = (able: boolean) =>
  vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue((able ? { getExtension: () => null } : null) as unknown as null);

test('INV-19 without 3D on the device, the room is a still picture that says what it shows', () => {
  canDraw(false);
  const { rerender } = render(<Room level="moving" warmth={0} describe={describe} />);
  expect(screen.getByAltText('He looks away.')).toBeTruthy();
  rerender(<Room level="moving" warmth={1} describe={describe} />);
  expect(screen.getByAltText('He looks at you.')).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
});

test('INV-19 the still level never starts 3D', () => {
  canDraw(true);
  render(<Room level="still" warmth={0} describe={describe} />);
  expect(screen.getByAltText('He looks away.')).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
});

test('INV-19 when 3D breaks, the still picture stays', async () => {
  canDraw(true);
  room3D.breaks = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<Room level="moving" warmth={0} describe={describe} />);
  await vi.waitFor(() => expect(start).toHaveBeenCalled());
  expect(screen.getByAltText('He looks away.')).toBeTruthy();
});

test('INV-19 when the device takes 3D away, the still picture comes back', async () => {
  canDraw(true);
  render(<Room level="moving" warmth={0.5} describe={describe} />);
  fireEvent.click(await screen.findByText('ready'));
  expect(screen.getByRole('img').getAttribute('aria-label')).toBe('He looks up.');
  expect(screen.queryByAltText('He looks at you.')).toBeNull();
  fireEvent.click(screen.getByText('lost'));
  expect(screen.getByAltText('He looks at you.')).toBeTruthy();
});

/** Stands in for the browser's sound, and remembers every change of loudness. */
function listen() {
  const heard = { started: 0, closed: 0, loud: [] as number[] };
  const param = (keep: boolean) => ({
    value: 0,
    setTargetAtTime: (v: number) => keep && heard.loud.push(v),
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    cancelScheduledValues: () => {},
  });
  const node = (keep = false) => ({
    gain: param(keep),
    frequency: param(false),
    Q: param(false),
    playbackRate: param(false),
    connect: () => {},
    start: () => {},
    stop: () => {},
  });
  class Audio {
    currentTime = 0;
    sampleRate = 100;
    destination = {};
    gains = 0;
    constructor() {
      heard.started++;
    }
    // The first one made is the loudness of the whole room.
    createGain = () => node(this.gains++ === 0);
    createBiquadFilter = () => node();
    createOscillator = () => node();
    createBufferSource = () => node();
    createBuffer = () => ({ getChannelData: () => new Float32Array(10) });
    close = async () => {
      heard.closed++;
    };
  }
  vi.stubGlobal('AudioContext', Audio);
  return heard;
}

test('INV-19 the room is silent until it is asked for, and can be heard without 3D', () => {
  canDraw(false);
  const heard = listen();
  const { rerender } = render(<Room level="still" warmth={0} describe={describe} />);
  expect(heard.started).toBe(0);
  rerender(<Room level="still" warmth={0} describe={describe} sound />);
  expect(heard.started).toBe(1);
  expect(heard.loud.at(-1)).toBeGreaterThan(0);
  rerender(<Room level="still" warmth={0} describe={describe} sound={false} />);
  expect(heard.loud.at(-1)).toBe(0);
});

test('while somebody speaks the room is 12 decibels quieter', () => {
  canDraw(false);
  const heard = listen();
  const { rerender } = render(<Room level="still" warmth={0} describe={describe} sound />);
  const before = heard.loud.at(-1) ?? 0;
  rerender(<Room level="still" warmth={0} describe={describe} sound speaking />);
  expect(20 * Math.log10((heard.loud.at(-1) ?? 0) / before)).toBeCloseTo(-12, 0);
  rerender(<Room level="still" warmth={0} describe={describe} sound />);
  expect(heard.loud.at(-1)).toBe(before);
});
