// Reads a finished 3D file and counts what a phone will have to load and draw.
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

/** What one room may cost: docs/02-system-design.md, section 12.1, and docs/04-design-system.md, part 4.
 * Mr. Joshi's share was raised from 25,000 by the lead after the phone test of S1-12: phones had speed to spare.
 * With his live shadow, which draws him twice, at most 110,000 triangles are drawn: apps/web/e2e-room checks that. */
export const BUDGET = { bytes: 1_500_000, triangles: 80_000, drawCalls: 60, room: 45_000, joshi: 40_000 };
export const FILES = ['room.glb', 'joshi.glb', 'light-wary.webp', 'light-trusting.webp'];
export const ASSETS = `${import.meta.dirname}/../assets/`;

export async function io() {
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
}

export async function measure(name, folder = ASSETS) {
  const bytes = readFileSync(folder + name);
  if (!name.endsWith('.glb')) return { name, bytes: bytes.length, triangles: 0, drawCalls: 0 };
  const root = (await (await io()).readBinary(bytes)).getRoot();
  const parts = root.listMeshes().flatMap((m) => m.listPrimitives());
  const triangles = parts.reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  const pictures = root.listTextures().map((t) => `${t.getName() || 'picture'} ${t.getSize()?.join('x')}`);
  const poses = root.listAnimations().map((a) => a.getName());
  return { name, bytes: bytes.length, triangles, drawCalls: parts.length, pictures, poses };
}
