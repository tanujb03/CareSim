/**
 * The two materials of the clay home.
 * The room carries its own light in two pictures, so nothing in it is lit while it runs. Mr. Joshi is lit live, and his
 * surface shifts a little with each pose, as if touched again by hand. That idea comes from claymation (fournarin) and
 * claycore (Kunal Siyag), both MIT. The code here is our own.
 */
import {
  DataTexture,
  DoubleSide,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  type Texture,
  Vector2,
} from 'three';

/** Shared by all materials, so one change reaches everything. */
export interface Mood {
  warmth: IUniform<number>;
  shift: IUniform<Vector2>;
  touch: IUniform<number>;
  /** How far the wind lifts the curtain, and how far the calendar swings, in metres. */
  air: IUniform<Vector2>;
  /** For the High level: from which distance on the room is out of focus, and where fully. 0 and 0: never. */
  sharp: IUniform<Vector2>;
}
export const newMood = (): Mood => ({
  warmth: { value: 0 },
  shift: { value: new Vector2() },
  touch: { value: 1 },
  air: { value: new Vector2() },
  sharp: { value: new Vector2() },
});

// Blender's pictures were made with a little more contrast when he trusts you. This brings the browser close to them.
const FINISH = /* glsl */ `
#include <colorspace_fragment>
{
  float grey = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 full = mix(vec3(grey), gl_FragColor.rgb, mix(1.0, 1.12, warmth));
  gl_FragColor.rgb = mix(full, full * full * (3.0 - 2.0 * full), mix(0.0, 0.42, warmth));
}`;

// The room is one piece. The curtain and the calendar are found by where they hang (art/home.py), and only they move.
const AIR = /* glsl */ `
vec4 placed = modelMatrix * vec4(transformed, 1.0);
if (placed.x > -1.735 && placed.x < -1.55 && placed.z < -0.75 && placed.y > 0.9 && placed.y < 2.232) {
  float low = (2.232 - placed.y) / 1.3;
  float free = low * low * smoothstep(-0.75, -0.9, placed.z);
  placed.x += air.x * free * (1.0 + 0.25 * sin(placed.y * 7.0 + air.x * 9.0));
  placed.z -= air.x * free * 0.35;
}
if (placed.z < -1.32 && placed.z > -1.345 && placed.x > 0.14 && placed.x < 0.46 && placed.y > 1.6 && placed.y < 1.7)
  placed.xz += vec2(0.25, 1.0) * air.y;
vec4 mvPosition = viewMatrix * placed;
gl_Position = projectionMatrix * mvPosition;`;

// How soft each point should become, kept in alpha for focus.ts.
const SOFTNESS = /* glsl */ `
if (sharp.y > 0.0) gl_FragColor.a = 1.0 - smoothstep(sharp.x, sharp.y, 1.0 / gl_FragCoord.w);`;

export function roomMaterial(
  map: Texture | null,
  mood: Mood,
  light: { wary: Texture; trusting: Texture; waryScale: number; trustingScale: number },
) {
  const material = new MeshBasicMaterial({ map });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      warmth: mood.warmth,
      air: mood.air,
      sharp: mood.sharp,
      lightWary: { value: light.wary },
      lightTrusting: { value: light.trusting },
      scales: { value: new Vector2(light.waryScale, light.trustingScale) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vLight;\nuniform vec2 air;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLight = uv1;')
      .replace('#include <project_vertex>', AIR);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vLight;
uniform float warmth;
uniform vec2 sharp;
uniform vec2 scales;
uniform sampler2D lightWary;
uniform sampler2D lightTrusting;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
diffuseColor.rgb *= mix(texture2D(lightWary, vLight).rgb * scales.x, texture2D(lightTrusting, vLight).rgb * scales.y, warmth);`,
      )
      .replace('#include <colorspace_fragment>', `${FINISH}\n${SOFTNESS}`);
  };
  return material;
}

const SIDE = 128;

/** Small dents and a few fingerprints, as a picture that repeats. Made here, so it costs no download. */
export function fingerprints(): DataTexture {
  const height = new Float32Array(SIDE * SIDE);
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const near = (a: number, b: number) => ((a - b + SIDE * 1.5) % SIDE) - SIDE / 2;
  const add = (radius: number, value: (r: number) => number) => {
    const cx = next() * SIDE;
    const cy = next() * SIDE;
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++) {
        const r = Math.hypot(near(x, cx), near(y, cy) * 1.3) / radius;
        if (r < 1) height[y * SIDE + x] = (height[y * SIDE + x] ?? 0) + value(r) * (1 - r * r);
      }
  };
  for (let i = 0; i < 70; i++) {
    const sign = next() > 0.5 ? 1 : -1;
    add(6 + next() * 16, () => sign * 0.6);
  }
  for (let i = 0; i < 5; i++) add(15 + next() * 6, (r) => 0.35 * Math.sin(r * 26));
  const at = (x: number, y: number) => height[((y + SIDE) % SIDE) * SIDE + ((x + SIDE) % SIDE)] ?? 0;
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++)
      data.set(
        [128 + (at(x - 1, y) - at(x + 1, y)) * 90, 128 + (at(x, y - 1) - at(x, y + 1)) * 90, 255, 255],
        (y * SIDE + x) * 4,
      );
  const texture = new DataTexture(data, SIDE, SIDE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Turns a material of the finished file into clay that catches the live light. */
export function clayMaterial(from: MeshStandardMaterial, mood: Mood, prints: Texture) {
  const material = new MeshStandardMaterial({
    map: from.map,
    normalMap: from.normalMap,
    roughness: from.roughness,
    metalness: 0,
    // A fold of cloth can show its back. Without this it would look like a hole.
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      warmth: mood.warmth,
      shift: mood.shift,
      touch: mood.touch,
      prints: { value: prints },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float warmth;\nuniform float touch;\nuniform vec2 shift;\nuniform sampler2D prints;',
      )
      // The browser's colours come out paler than Blender's. White cloth stays as it is; wool, towel and skin get deeper.
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.1));',
      )
      // Unglazed clay hardly shines. His eyes and spectacles do.
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nif (roughness > 0.5) reflectedLight.directSpecular *= 0.25;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
normal = normalize(normal + vec3((texture2D(prints, vMapUv * 7.0 + shift).xy - 0.5) * 0.34 * touch, 0.0));`,
      )
      .replace('#include <colorspace_fragment>', FINISH);
  };
  return material;
}
