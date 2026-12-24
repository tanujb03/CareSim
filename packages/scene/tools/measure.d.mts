export interface Measured {
  name: string;
  bytes: number;
  triangles: number;
  drawCalls: number;
  pictures?: string[];
  poses?: string[];
}
export const BUDGET: Record<'bytes' | 'triangles' | 'drawCalls' | 'room' | 'joshi', number>;
export const FILES: string[];
export const ASSETS: string;
export function measure(name: string, folder?: string): Promise<Measured>;
