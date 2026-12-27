// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Level } from './levels.ts';
import { type PoseName, takeUp } from './poses.ts';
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
  vi.useRealTimers();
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
const seen = () =>
  [...room().querySelectorAll('img')].filter((img) => img.style.opacity === '1').map((img) => img.dataset.still);
const load = () => {
  for (const img of room().querySelectorAll('img')) fireEvent.load(img);
};

test('INV-19 without 3D on the device, the room is a still picture that says what it shows', () => {
  canDraw(false);
  const { rerender } = render(<Room level="auto" warmth={0} describe={WORDS} />);
  expect(picture()).toEqual(['1-wary-phone']);
  load();
  expect(seen()).toEqual(['1-wary-phone']);
  rerender(<Room level="auto" warmth={1} cue="open_hands" describe={WORDS} />);
  expect(picture()).toEqual(['1-wary-phone', '5-open_hands-phone']);
  // Until the next one has come, the one before is seen.
  expect(seen()).toEqual(['1-wary-phone']);
  load();
  expect(seen()).toContain('5-open_hands-phone');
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
  // It lies ready under the moving room, so nothing is ever empty.
  load();
  expect(seen()).toEqual(['3-looks_up-phone']);
  fireEvent.click(screen.getByText('lost'));
  expect(room().dataset.room).toBe('still');
  expect(seen()).toEqual(['3-looks_up-phone']);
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
  expect(room().dataset.level).toBe('low');
  rerender(<Room level="high" warmth={0.5} describe={WORDS} />);
  expect(await screen.findByText('slow, high')).toBeTruthy();
  expect(room().dataset.level).toBe('high');
  // Back on "auto" it remembers what this device could not do.
  rerender(<Room level="auto" warmth={0.5} describe={WORDS} />);
  expect(room().dataset.level).toBe('low');
});

/** The picture after these cues, one after the other, at this much trust. */
const after = (warmth: number, cues: PoseName[], wide = false, beside = false) => {
  let sits = takeUp(cues[0] ?? 'wary', undefined, warmth);
  for (const cue of cues.slice(1)) sits = takeUp(cue, sits, warmth);
  return stillFor(sits, warmth, wide, beside);
};

test('there is a still picture for every step and every cue of scenario 1, on both shapes of screen', () => {
  for (const warmth of [0, 0.25, 0.5, 0.75, 1])
    for (const wide of [true, false]) {
      const [step, shape] = [`${warmth * 4 + 1}`, wide ? 'wide' : 'phone'];
      // The cues and nudges of its three stages.
      expect(after(warmth, ['wary'], wide)).toBe(`${step}-wary-${shape}`);
      expect(after(warmth, ['wary', 'looks_to_window'], wide)).toBe(`${step}-wary--looks_to_window-${shape}`);
      expect(after(warmth, ['looks_up', 'looks_down'], wide)).toBe(`${step}-looks_up--looks_down-${shape}`);
      expect(after(warmth, ['open_hands', 'settled'], wide)).toBe(`${step}-settled-${shape}`);
      // Any other pose shows the one of his trust.
      expect(STILLS[after(warmth, ['leans_in'], wide) ?? '']).toBeDefined();
      expect(STILLS[after(warmth, ['tired', 'listens'], wide, true) ?? '']).toBeDefined();
    }
});

test('in still pictures too the towel stays where it was, and at his level he does not look away', () => {
  expect(after(0.75, ['settled'])).toBe('4-settled_folded-phone');
  expect(after(0.75, ['open_hands', 'settled'])).toBe('4-settled-phone');
  expect(after(0, ['wary', 'looks_down'], false, true)).toBe('1-wary-beside-phone');
  canDraw(false);
  const { rerender } = render(<Room level="low" warmth={0.5} cue="wary" describe={WORDS} />);
  rerender(<Room level="low" warmth={0.5} cue="looks_to_window" describe={WORDS} />);
  expect(picture().at(-1)).toBe('3-wary--looks_to_window-phone');
  // A name nobody knows changes nothing.
  rerender(<Room level="low" warmth={0.5} cue="reaches_for_the_chair" describe={WORDS} />);
  expect(picture().at(-1)).toBe('3-wary--looks_to_window-phone');
});

test('back to the picture just before, as after a save that failed, it comes back on top', () => {
  canDraw(false);
  const { rerender } = render(<Room level="low" warmth={0} cue="wary" describe={WORDS} />);
  load();
  rerender(<Room level="low" warmth={0.5} cue="looks_up" describe={WORDS} />);
  load();
  expect(seen().at(-1)).toBe('3-looks_up-phone');
  // It is loaded already, so it does not say again that it has come.
  rerender(<Room level="low" warmth={0} cue="wary" describe={WORDS} />);
  expect(seen().at(-1)).toBe('1-wary-phone');
});

test('INV-19 when a picture does not come, the words stand on the wall, and it is tried again', async () => {
  canDraw(false);
  vi.useFakeTimers();
  render(<Room level="low" warmth={0} describe={WORDS} />);
  const first = room().querySelector('img');
  expect(screen.queryByText(WORDS)).toBeNull();
  if (first) fireEvent.error(first);
  expect(screen.getByText(WORDS)).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(2100));
  const second = room().querySelector('img');
  expect(second).not.toBe(first);
  load();
  expect(seen()).toEqual(['1-wary-phone']);
  expect(screen.queryByText(WORDS)).toBeNull();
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
function listen(online = true) {
  const heard = { started: 0, closed: 0, loud: [] as number[], loaded: [] as string[], played: 0 };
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
    start: () => {
      heard.played++;
    },
    stop: () => {},
  });
  class Audio {
    currentTime = 0;
    destination = {};
    gains = 0;
    constructor() {
      heard.started++;
    }
    // The first one made is the loudness of the whole room.
    createGain = () => node(this.gains++ === 0);
    createBufferSource = () => node();
    decodeAudioData = async () => ({});
    close = async () => {
      heard.closed++;
    };
  }
  vi.stubGlobal('AudioContext', Audio);
  vi.stubGlobal('fetch', async (url: string) => {
    heard.loaded.push(url);
    return { ok: online, status: 503, arrayBuffer: async () => new ArrayBuffer(0) };
  });
  return heard;
}

test('INV-19 the room is silent until it is asked for, and can be heard without 3D', () => {
  canDraw(false);
  const heard = listen();
  const { rerender } = render(<Room level="low" warmth={0} describe={WORDS} />);
  expect([heard.started, heard.loaded.length]).toEqual([0, 0]);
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

test('after a press the fan runs, and without a connection the room is only silent', async () => {
  canDraw(false);
  const heard = listen();
  render(<Room level="low" warmth={1} describe={WORDS} sound />);
  await vi.waitFor(() => expect(heard.played).toBe(1));
  expect(heard.loaded).toHaveLength(6);
  cleanup();
  const nothing = listen(false);
  render(<Room level="low" warmth={1} describe={WORDS} sound />);
  await vi.waitFor(() => expect(nothing.loaded).toHaveLength(6));
  await new Promise((done) => setTimeout(done, 20));
  expect(nothing.played).toBe(0);
  expect(room()).toBeTruthy();
});
