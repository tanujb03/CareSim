// Packs the files Blender made (art/out) into packages/scene/assets, and prints what the room costs.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { ASSETS, BUDGET, FILES, measure } from './measure.mjs';

const FROM = `${import.meta.dirname}/../../../art/out/`;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
mkdirSync(ASSETS, { recursive: true });

for (const name of FILES) {
  if (!name.endsWith('.glb')) {
    copyFileSync(FROM + name, ASSETS + name);
    continue;
  }
  const doc = await io.readBinary(readFileSync(FROM + name));
  // His poses are in src/poses.ts. The ones in this file are only for the shadow in the room's light: art/room.py.
  for (const pose of doc.getRoot().listAnimations()) {
    for (const part of [...pose.listChannels(), ...pose.listSamplers()]) part.dispose();
    pose.dispose();
  }
  // keepAttributes: the second set of picture positions is for the light, which no material in the file mentions.
  await doc.transform(
    dedup(),
    prune({ keepAttributes: true, keepLeaves: true }),
    weld(),
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeTexcoord: 14 }),
  );
  writeFileSync(ASSETS + name, await io.writeBinary(doc));
}

const all = await Promise.all(FILES.map((f) => measure(f)));
console.table(
  all.map(({ name, bytes, triangles, drawCalls }) => ({ name, KB: Math.round(bytes / 1000), triangles, drawCalls })),
);
for (const f of all)
  if (f.pictures)
    console.log(f.name, 'pictures:', f.pictures.join(', '), f.poses?.length ? `poses: ${f.poses.join(', ')}` : '');
const sum = (key) => all.reduce((n, f) => n + f[key], 0);
console.log(
  `Whole room: ${Math.round(sum('bytes') / 1000)} KB of ${BUDGET.bytes / 1000}, ${sum('triangles')} triangles, ${sum('drawCalls')} draw calls of ${BUDGET.drawCalls}`,
);
