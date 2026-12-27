export interface Measured {
  name: string;
  bytes: number;
  triangles: number;
  drawCalls: number;
  pictures?: string[];
  poses?: string[];
}
export const BUDGET: Record<'bytes' | 'drawCalls' | 'room' | 'joshi', number>;
export const FILES: string[];
/** Reads and writes our 3D files. */
export function io(): Promise<import('@gltf-transform/core').NodeIO>;
export const ASSETS: string;
export function measure(name: string, folder?: string): Promise<Measured>;
