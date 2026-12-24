import type { Load } from '@caresim/scene';

export interface Result {
  seconds: number;
  average: number;
  slowest: number;
  start: number;
  end: number;
  under30: number;
  longestWait: number;
}

const mean = (list: number[]) => Math.round(list.reduce((a, b) => a + b, 0) / Math.max(1, list.length));

/** Sums up a test. "drawn" counts, because during a test the room is drawn at every chance. */
export function resultOf(reports: Load[]): Result {
  // The first two seconds still prepare the graphics chip.
  const frames = reports.slice(2).map((r) => r.drawn);
  return {
    seconds: frames.length,
    average: mean(frames),
    slowest: Math.min(...frames),
    start: mean(frames.slice(0, 30)),
    end: mean(frames.slice(-30)),
    under30: frames.filter((f) => f < 30).length,
    longestWait: Math.max(...reports.slice(2).map((r) => r.longestWait)),
  };
}
