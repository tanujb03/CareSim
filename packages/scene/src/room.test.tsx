// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Level } from './levels.ts';
import { Room } from './room.tsx';
import { stillFor } from './still.tsx';
import { STILLS } from './stills.gen.ts';

const WORDS = 'He looks up. The towel is on his lap.';
interface Fake {
  onReady: () => void;
  onLost: () => void;
  onLevel: (level: Level) => void;
  level: Level;
}
const { start, room3D } = vi.hoisted(() => ({ start: vi.fn(), room3D: { breaks: false } }));
vi.mock('./room-3d.tsx', () => ({
  default: ({ onReady, onLost, onLevel, level }: Fake) => {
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
        <button type="button" onClick={() => onLevel(level === 'high' ? 'medium' : 'low')}>
          slow, {level}
        </button>
      </>
    );
  },
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  start.mockClear();
  room3D.breaks = false;
});
const canDraw = (able: boolean) =>
  vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue((able ? { getExtension: () => null } : null) as unknown as null);

const room = () => screen.getByRole('img', { name: WORDS });
const picture = () => [...room().querySelectorAll('img')].map((img) => img.dataset.still);
const load = () => {
  for (const img of room().querySelectorAll('img')) fireEvent.load(img);
};

test('INV-19 without 3D on the device, the room is a still picture that says what it shows', () => {
  canDraw(false);
  const { rerender } = render(<Room level="auto" warmth={0} describe={WORDS} />);
  expect(picture()).toEqual(['1-wary-phone']);
  load();
  // The next picture fades in over the one before. Nothing is empty in between.
  rerender(<Room level="auto" warmth={1} cue="settled" describe={WORDS} />);
  expect(picture().at(-1)).toBe('5-settled-phone');
  expect(start).not.toHaveBeenCalled();
});

test('INV-19 the low level never starts 3D', () => {
  canDraw(true);
  render(<Room level="low" warmth={0} describe={WORDS} />);
  expect(room().dataset.room).toBe('still');
  expect(start).not.toHaveBeenCalled();
});

test('INV-19 when 3D breaks, the still picture stays', async () => {
  canDraw(true);
  room3D.breaks = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<Room level="medium" warmth={0} describe={WORDS} />);
  await vi.waitFor(() => expect(start).toHaveBeenCalled());
  expect(picture()).toEqual(['1-wary-phone']);
});

test('INV-19 when the device takes 3D away, the still picture comes back, with the same words', async () => {
  canDraw(true);
  render(<Room level="medium" warmth={0.5} describe={WORDS} />);
  fireEvent.click(await screen.findByText('ready'));
  expect(room().dataset.room).toBe('moving');
  expect(picture()).toEqual([]);
  fireEvent.click(screen.getByText('lost'));
  expect(room().dataset.room).toBe('still');
  expect(picture()).toEqual(['3-looks_up-phone']);
});

test('INV-19 when pictures come too slowly, the moving room stays until the still picture is there', async () => {
  canDraw(true);
  render(<Room level="auto" warmth={0.5} describe={WORDS} />);
  fireEvent.click(await screen.findByText('ready'));
  fireEvent.click(screen.getByText('slow, medium'));
  expect(room().dataset.level).toBe('low');
  expect(screen.queryByText('lost')).not.toBeNull();
  await new Promise((done) => setTimeout(done, 400));
  expect(screen.queryByText('lost')).not.toBeNull();
  load();
  await vi.waitFor(() => expect(screen.queryByText('lost')).toBeNull());
  expect(room().dataset.room).toBe('still');
});

test('whoever chooses a level in Me is obeyed, also upwards after it went down by itself', async () => {
  canDraw(true);
  const { rerender } = render(<Room level="auto" warmth={0.5} describe={WORDS} />);
  fireEvent.click(await screen.findByText('ready'));
  fireEvent.click(screen.getByText('slow, medium'));
  expect(room().dataset['level']).toBe('low');
  rerender(<Room level="high" warmth={0.5} describe={WORDS} />);
  expect(await screen.findByText('slow, high')).toBeTruthy();
  expect(room().dataset['level']).toBe('high');
  // Back on "auto" it remembers what this device could not do.
  rerender(<Room level="auto" warmth={0.5} describe={WORDS} />);
  expect(room().dataset['level']).toBe('low');
});

test('there is a still picture for every step and every cue of scenario 1, on both shapes of screen', () => {
  for (const warmth of [0, 0.25, 0.5, 0.75, 1])
    for (const wide of [true, false]) {
      const own = `${warmth * 4 + 1}`;
      for (const cue of ['wary', 'looks_to_window', 'looks_up', 'looks_down', 'open_hands', 'settled'])
        expect(stillFor(warmth, cue, wide)).toBe(`${own}-${cue}-${wide ? 'wide' : 'phone'}`);
      // Any other pose shows the one of his trust.
      expect(STILLS[stillFor(warmth, 'leans_in', wide)]).toBeDefined();
      expect(STILLS[stillFor(warmth, undefined, wide)]).toBeDefined();
    }
});

test('a home without a room of its own shows the words on a plain wall, and never Mr. Joshi', () => {
  canDraw(true);
  const says = 'Meera holds out the strip of tablets to you.';
  const { container } = render(<Room home="meera_kitchen" level="high" warmth={0.5} describe={says} />);
  expect(screen.getByText(says)).toBeTruthy();
  expect(container.querySelector('img, canvas')).toBeNull();
  expect(start).not.toHaveBeenCalled();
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
  const { rerender } = render(<Room level="low" warmth={0} describe={WORDS} />);
  expect(heard.started).toBe(0);
  rerender(<Room level="low" warmth={0} describe={WORDS} sound />);
  expect(heard.started).toBe(1);
  expect(heard.loud.at(-1)).toBeGreaterThan(0);
  rerender(<Room level="low" warmth={0} describe={WORDS} sound={false} />);
  expect(heard.loud.at(-1)).toBe(0);
});

test('while somebody speaks the room is 12 decibels quieter', () => {
  canDraw(false);
  const heard = listen();
  const { rerender } = render(<Room level="low" warmth={0} describe={WORDS} sound />);
  const before = heard.loud.at(-1) ?? 0;
  rerender(<Room level="low" warmth={0} describe={WORDS} sound speaking />);
  expect(20 * Math.log10((heard.loud.at(-1) ?? 0) / before)).toBeCloseTo(-12, 0);
  rerender(<Room level="low" warmth={0} describe={WORDS} sound />);
  expect(heard.loud.at(-1)).toBe(before);
});
