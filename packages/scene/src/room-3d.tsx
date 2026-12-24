'use client';
import { TIME, useReducedMotion } from '@caresim/ui';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useRef } from 'react';
import {
  AgXToneMapping,
  Color,
  type DirectionalLight,
  type HemisphereLight,
  Mesh,
  type PerspectiveCamera,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clayMaterial, fingerprints, type Mood, newMood, roomMaterial } from './clay.ts';
import { dress, Figure } from './figure.ts';
import { between, blink, breath, glance, glancing, heldMoment, poseStep, type Steps, smooth } from './movement.ts';

/** What the counter shows. Taken once a second. */
export interface Load {
  /** Pictures drawn in the last second. While nothing but the clay moves this is 12, on purpose. */
  drawn: number;
  /** The longest wait between two moments the phone was ready to draw, in ms. */
  longestWait: number;
  /** How often the phone was ready to draw in the last second. This is the number to judge a phone by. */
  ready: number;
  drawCalls: number;
  triangles: number;
  /** Worked out from sizes, in MB. A browser does not tell the real number. */
  graphicsMB: number;
}

export interface Room3DProps {
  warmth: number;
  /** For measuring: draws at every chance instead of 12 times a second. */
  always?: boolean;
  /** How often his large movements change: this many times a second, or at every picture. Blinks, breath and prints stay at 12. */
  steps?: Steps;
  onLoad?: (load: Load) => void;
  onReady?: () => void;
  /** The device took the 3D away, for example because its memory ran short. */
  onLost?: () => void;
}

const ROOM = new URL('../assets/room.glb', import.meta.url).href;
const JOSHI = new URL('../assets/joshi.glb', import.meta.url).href;
const LIGHTS = [
  new URL('../assets/light-wary.webp', import.meta.url).href,
  new URL('../assets/light-trusting.webp', import.meta.url).href,
];

// The camera of the approved pictures (docs/design/art/home.py), and the part of its picture the screen Practice shows.
const FULL_HEIGHT = 662.5 / 560;
const FROM_TOP = 11 / 560;
const FULL_SHAPE = 960 / 1060;
const FIELD = 34.49;
const LOW = { at: new Vector3(-0.46, 1.33, 1.94), to: new Vector3(0.05, 1.1, -0.1) };
const HIGH = { at: new Vector3(-0.42, 1.24, 1.7), to: new Vector3(0.05, 1.1, -0.1) };

// Light on Mr. Joshi himself: the window on his right side, and the room around him.
const SUN = { low: new Color(0.7, 0.83, 1), high: new Color(1, 0.9, 0.78) };
const SKY = { low: new Color(0.62, 0.76, 0.92), high: new Color(1, 0.94, 0.85) };
const GROUND = { low: new Color(0.3, 0.4, 0.42), high: new Color(0.62, 0.5, 0.4) };

const withMeshopt = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

interface Home {
  mood: Mood;
  figure: Figure;
}
// Loaded files are kept and shared, so each is given its materials only once.
const furnished = new WeakMap<GLTF, Home>();

function furnish(room: GLTF, joshi: GLTF, wary: Texture, trusting: Texture): Home {
  const before = furnished.get(room);
  if (before) return before;
  const mood = newMood();
  for (const picture of [wary, trusting]) {
    picture.flipY = false;
    picture.colorSpace = SRGBColorSpace;
  }
  let scales: { wary: number; trusting: number } | undefined;
  room.scene.traverse((o) => {
    if (typeof o.userData.light === 'string') scales = JSON.parse(o.userData.light);
  });
  if (!scales) throw new Error('room.glb does not say how strong its light is');
  const light = { wary, trusting, waryScale: scales.wary, trustingScale: scales.trusting };
  dress(room.scene, (from) => roomMaterial(from.map, mood, light));
  const prints = fingerprints();
  dress(joshi.scene, (from) => clayMaterial(from, mood, prints));
  joshi.scene.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  // Where home.py seats him, and where the shadow in the light pictures was made.
  joshi.scene.position.set(0.02, -0.022, -0.13);
  joshi.scene.rotation.y = -0.16;
  const home = { mood, figure: new Figure(joshi.scene, joshi.animations) };
  furnished.set(room, home);
  return home;
}

/** Lays a copy of the last picture over the canvas and fades it out. Must run in the same moment as drawing. */
function fadeFromCopy(canvas: HTMLCanvasElement) {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext('2d')?.drawImage(canvas, 0, 0);
  Object.assign(copy.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  canvas.parentElement?.append(copy);
  const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TIME.open, fill: 'forwards' });
  fade.onfinish = fade.oncancel = () => copy.remove();
}

function Stage({ warmth, always = false, steps = 12, onLoad, onReady, onLost }: Room3DProps) {
  const [room, joshi] = useLoader(GLTFLoader, [ROOM, JOSHI], withMeshopt);
  const [wary, trusting] = useLoader(TextureLoader, LIGHTS);
  const { gl, scene, size, camera } = useThree();
  const still = useReducedMotion();
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const target = useRef(warmth);
  target.current = warmth;
  const reports = useRef({ onLoad, onReady, onLost });
  reports.current = { onLoad, onReady, onLost };

  if (!room || !joshi || !wary || !trusting) throw new Error('The room did not load');
  const { mood, figure } = furnish(room, joshi, wary, trusting);

  const redraw = useRef(true);
  useEffect(() => {
    const lens = camera as PerspectiveCamera;
    const full = size.height * FULL_HEIGHT;
    lens.fov = FIELD;
    lens.aspect = FULL_SHAPE;
    const wide = full * FULL_SHAPE;
    lens.setViewOffset(wide, full, (wide - size.width) / 2, size.height * FROM_TOP, size.width, size.height);
    lens.updateProjectionMatrix();
    redraw.current = true;
  }, [camera, size]);

  useEffect(() => {
    let request = 0;
    let shown = target.current;
    let from = shown;
    let to = shown;
    let started = 0;
    let lastStep = -1;
    let lastMove = -1;
    /** His trust at that moment. Camera and light do not wait for it. */
    let held = shown;
    let lastTick = 0;
    let second = 0;
    let drawn = 0;
    let ready = 0;
    let longest = 0;
    const at = new Vector3();
    const look = new Vector3();
    const canvas = gl.domElement;

    const draw = (now: number) => {
      const step = poseStep(now);
      const moved = heldMoment(now, steps);
      const newPose = step !== lastStep || moved !== lastMove;
      mood.warmth.value = shown;
      if (newPose || redraw.current) {
        lastStep = step;
        if (moved !== lastMove || redraw.current) held = shown;
        lastMove = moved;
        const ms = step * TIME.frame;
        const calm = { glance: { pose: 'wary' as const, part: 0 }, blink: 0, breath: 0 };
        figure.place(held, still ? calm : { glance: glance(moved, held), blink: blink(ms), breath: breath(ms) });
        mood.touch.value = 1;
        if (!still) mood.shift.value.set(((step % 3) - 1) * 0.012, ((step % 2) - 0.5) * 0.014);
        gl.shadowMap.needsUpdate = true;
      }
      const near = still ? 0.5 : shown;
      at.lerpVectors(LOW.at, HIGH.at, near);
      look.lerpVectors(LOW.to, HIGH.to, near);
      camera.position.copy(at);
      camera.lookAt(look);
      if (sun.current && sky.current) {
        sun.current.color.lerpColors(SUN.low, SUN.high, shown);
        // Softer while he is wary: the dim light has no hard edges.
        sun.current.shadow.intensity = between(0.55, 0.85, shown);
        sun.current.intensity = between(1.35, 3.6, shown);
        sky.current.color.lerpColors(SKY.low, SKY.high, shown);
        sky.current.groundColor.lerpColors(GROUND.low, GROUND.high, shown);
        sky.current.intensity = between(1.15, 2.3, shown);
      }
      gl.toneMappingExposure = 2 ** between(0.3, 0.12, shown);
      gl.render(scene, camera);
      redraw.current = false;
      drawn++;
    };

    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (lastTick) longest = Math.max(longest, now - lastTick);
      lastTick = now;
      ready++;
      if (target.current !== to) {
        from = shown;
        to = target.current;
        started = now;
        // Reduced motion: no movement, only a short fade from the old picture to the new one.
        if (still) {
          draw(now);
          fadeFromCopy(canvas);
          shown = to;
          redraw.current = true;
        }
      }
      const moving = shown !== to;
      if (moving) {
        const part = smooth(0, TIME.mood, now - started);
        shown = part >= 1 ? to : between(from, to, part);
      }
      // Camera and light move smoothly. When only the clay moves, 12 pictures a second are enough and spare the battery.
      if (
        always ||
        moving ||
        redraw.current ||
        (!still && (poseStep(now) !== lastStep || (glancing(now, shown) && heldMoment(now, steps) !== lastMove)))
      )
        draw(now);
      if (now - second >= 1000) {
        if (second && reports.current.onLoad) {
          let graphics = 0;
          const seen = new Set<unknown>();
          const add = (thing: unknown, size: number) => {
            if (!seen.has(thing)) graphics += size;
            seen.add(thing);
          };
          scene.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            for (const a of Object.values(o.geometry.attributes)) {
              const array = 'array' in (a as object) ? (a as { array: ArrayBufferView }).array : undefined;
              if (array) add(array.buffer, array.buffer.byteLength);
            }
            for (const value of Object.values(o.material))
              if (value instanceof Texture) add(value.source, picturesSize(value));
          });
          for (const picture of [wary, trusting]) add(picture.source, picturesSize(picture));
          // The canvas (two copies and depth, with 4 samples each) and the shadow picture.
          graphics += canvas.width * canvas.height * 4 * 10 + 512 * 512 * 4 * 2;
          const seconds = (now - second) / 1000;
          reports.current.onLoad({
            drawn: Math.round(drawn / seconds),
            ready: Math.round(ready / seconds),
            longestWait: Math.round(longest),
            drawCalls: gl.info.render.calls,
            triangles: gl.info.render.triangles,
            graphicsMB: Math.round(graphics / 1e6),
          });
        }
        second = now;
        drawn = ready = longest = 0;
      }
    };
    const back = () => {
      // Time spent in the background is not the phone's fault.
      lastTick = second = 0;
      drawn = ready = longest = 0;
      redraw.current = true;
    };
    const lost = () => reports.current.onLost?.();
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', back);
    request = requestAnimationFrame((now) => {
      draw(now);
      reports.current.onReady?.();
      request = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(request);
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', back);
    };
  }, [gl, scene, camera, mood, figure, still, always, steps, wary, trusting]);

  return (
    <>
      <primitive object={room.scene} />
      <primitive object={joshi.scene} />
      <hemisphereLight ref={sky} />
      <directionalLight
        ref={sun}
        position={[-1.7, 2.3, 1.7]}
        target-position={[0, 0.9, 0]}
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-camera-left={-0.8}
        shadow-camera-right={0.8}
        shadow-camera-top={0.9}
        shadow-camera-bottom={-0.9}
        shadow-camera-near={1}
        shadow-camera-far={5}
        shadow-radius={9}
        shadow-blurSamples={16}
        shadow-normalBias={0.012}
      />
    </>
  );
}

const picturesSize = (t: Texture) => {
  const image = t.image as { width?: number; height?: number } | undefined;
  return ((image?.width ?? 0) * (image?.height ?? 0) * 4 * 4) / 3;
};

/** The clay room, live. Use Room, which shows still pictures when this cannot run. */
export default function Room3D(props: Room3DProps) {
  return (
    <Canvas
      aria-hidden
      frameloop="never"
      flat
      dpr={[1, 2]}
      shadows="variance"
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ near: 0.1, far: 12 }}
      onCreated={({ gl }) => {
        gl.toneMapping = AgXToneMapping;
        // His own shadow changes only when his pose does.
        gl.shadowMap.autoUpdate = false;
      }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Suspense fallback={null}>
        <Stage {...props} />
      </Suspense>
    </Canvas>
  );
}
