// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Room } from './room.tsx';

const describe = { wary: 'He looks away.', trusting: 'He looks at you.' };
const start = vi.hoisted(() => vi.fn());
vi.mock('./room-3d.tsx', () => ({
  default: () => {
    start();
    throw new Error('3D broke');
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  start.mockClear();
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
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<Room level="moving" warmth={0} describe={describe} />);
  await vi.waitFor(() => expect(start).toHaveBeenCalled());
  expect(screen.getByAltText('He looks away.')).toBeTruthy();
});
