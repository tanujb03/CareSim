'use client';
import { TIME, useReducedMotion } from '@caresim/ui';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useRef } from 'react';
import {
  AgXToneMapping,
  Color,
  DataTexture,
  type DirectionalLight,
  type HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Actor } from './actor.ts';
import { frame, point, wideness } from './camera.ts';
import { clayMaterial, fingerprints, type Mood, newMood, roomMaterial } from './clay.ts';
import { isGesture, isPose } from './cues.ts';
import { dress, Figure } from './figure.ts';
import { Focus } from './focus.ts';
import { smooth } from './gestures.ts';
import type { Judge, Level } from './levels.ts';
import { calendar, curtain } from './life.ts';
import { between, blink, breath, glancing, poseStep } from './movement.ts';
import { noticing, withTrust } from './poses.ts';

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
  /** His trust, from 0 to 1. During a visit one of five steps: a quarter for each step of "mood". */
  warmth: number;
  /** What his body does: a name from cues.ts. Without one, his trust alone says how he sits. */
  cue?: string | undefined;
  /** A new value plays the same gesture once more, for example the number of the turn. */
  turn?: number | string | undefined;
  /** High softens what lies behind him. Medium draws no extras, and moves the camera 30 times a second. */
  level?: 'high' | 'medium' | undefined;
  /** The device has to show what it can do: draws at every chance until the judge has decided. */
  judge?: Judge | undefined;
  /** The judge says another level fits this device better. */
  onLevel?: ((level: Level) => void) | undefined;
  /** You have come down to his level (design 12.2). */
  beside?: boolean | undefined;
  /** An upright screen shows the whole room, as a lying one does. Then you step nearer, and see him close. */
  whole?: boolean | undefined;
  /** Somebody speaks: nothing in the room moves then, except himself. */
  speaking?: boolean | undefined;
  /** For pictures: stops the clock this many ms after he began to go from one cue to the other. */
  stop?: { from: string; ms: number } | undefined;
  /** For measuring: draws at every chance instead of 12 times a second. */
  always?: boolean;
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

// Light on Mr. Joshi himself: the window on his right side, and the room around him.
const SUN = { low: new Color(0.7, 0.83, 1), high: new Color(1, 0.9, 0.78) };
const SKY = { low: new Color(0.62, 0.76, 0.92), high: new Color(1, 0.94, 0.85) };
// What is seen of the sky through the bars of the window.
const DAY = { low: new Color(0.56, 0.65, 0.74), high: new Color(1, 0.92, 0.76) };
const GROUND = { low: new Color(0.3, 0.4, 0.42), high: new Color(0.62, 0.5, 0.4) };

/** How long it takes to come down to him, or to stand up again: as sitting down on a stool does. */
const SITS_DOWN = 1600;
/** Where his face and chest are, for the focus. */
const HIM = new Vector3(0.02, 1.1, 0.05);

const withMeshopt = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

/** For whoever writes a scenario or a figure. He himself just stays as he is. */
function report(cue: string | undefined) {
  if (process.env.NODE_ENV !== 'production' && cue && !isPose(cue) && !isGesture(cue))
    console.warn(`Mr. Joshi has no pose or gesture called "${cue}"`);
}

interface Home {
  mood: Mood;
  figure: Figure;
  /** Under the towel when it lies on the bed. The light pictures of the room do not know it there. */
  shade: Mesh<PlaneGeometry, MeshBasicMaterial>;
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
  const shade = new Mesh(
    new PlaneGeometry(0.46, 0.36),
    new MeshBasicMaterial({ map: softSpot(), color: 0x1a1410, transparent: true, depthWrite: false }),
  );
  shade.rotation.x = -Math.PI / 2;
  joshi.scene.add(shade);
  const home = { mood, figure: new Figure(joshi.scene), shade };
  furnished.set(room, home);
  return home;
}

/** A soft dark spot, made here so it costs no download. */
function softSpot() {
  const side = 32;
  const data = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const far = Math.max(Math.abs((i % side) + 0.5 - side / 2), Math.abs(Math.floor(i / side) + 0.5 - side / 2));
    data.set([255, 255, 255, 255 * smooth(side / 2, side / 4.5, far)], i * 4);
  }
  const texture = new DataTexture(data, side, side);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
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

function Stage(props: Room3DProps) {
  const {
    warmth,
    cue,
    turn,
    beside = false,
    whole = false,
    speaking,
    stop,
    level,
    judge,
    always = false,
    onLoad,
    onReady,
    onLost,
    onLevel,
  } = props;
  const [room, joshi] = useLoader(GLTFLoader, [ROOM, JOSHI], withMeshopt);
  const [wary, trusting] = useLoader(TextureLoader, LIGHTS);
  const { gl, scene, size, camera } = useThree();
  const still = useReducedMotion();
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const target = useRef({ warmth, cue, turn, beside, whole });
  target.current = { warmth, cue, turn, beside, whole };
  const stopped = useRef(stop);
  const hushed = useRef(speaking);
  hushed.current = speaking;
  const fine = useRef(level);
  fine.current = level;
  const reports = useRef({ onLoad, onReady, onLost, onLevel });
  reports.current = { onLoad, onReady, onLost, onLevel };

  if (!room || !joshi || !wary || !trusting) throw new Error('The room did not load');
  const { mood, figure, shade } = furnish(room, joshi, wary, trusting);

  const redraw = useRef(true);
  const screen = useRef(size);
  /** 1: as far away as the whole room needs. 0: as near as a visit. */
  const away = useRef(whole ? 1 : 0);
  useEffect(() => {
    screen.current = size;
    frame(camera as PerspectiveCamera, size, away.current);
    redraw.current = true;
  }, [camera, size]);

  useEffect(() => {
    let request = 0;
    const actor = new Actor();
    const { current: hold } = stopped;
    let asked = target.current;
    let shown = asked.warmth;
    let from = shown;
    let to = shown;
    let started = 0;
    let lastStep = -1;
    let lastTick = 0;
    let down = asked.beside ? 1 : 0;
    let downFrom = down;
    let sank = -SITS_DOWN;
    let awayFrom = away.current;
    let stepped = -SITS_DOWN;
    let calm = 0;
    let second = 0;
    let drawn = 0;
    let ready = 0;
    let longest = 0;
    const canvas = gl.domElement;
    const outside = new Color();
    scene.background = outside;
    const focus = new Focus();
    let aimed = 0;

    const draw = (now: number) => {
      const step = poseStep(now);
      lastStep = step;
      mood.warmth.value = shown;
      // Large movements follow every picture. Blinks, breath and fingerprints hold for one step of the clay.
      const ms = step * TIME.frame;
      const quiet = still || hold !== undefined;
      const { stance, folded, towel } = actor.at(now, shown, quiet);
      const high = fine.current === 'high';
      // Medium moves the camera 30 times a second. He himself always follows every picture.
      if (high || redraw.current || now - aimed > 32) {
        aimed = now;
        point(camera as PerspectiveCamera, screen.current, still ? 0.5 : shown, down, away.current);
      }
      figure.place(noticing(withTrust(stance, shown), smooth(0.45, 1, down)), folded, camera.position, {
        blink: quiet ? 0 : blink(ms),
        breath: quiet ? 0 : breath(ms),
      });
      // Wary, the room holds still around him. Trusting, it breathes. While somebody speaks it comes to rest.
      calm += ((hushed.current ? 0 : 1) - calm) * 0.12;
      const alive = quiet ? 0 : calm * between(0.12, 1, smooth(0.25, 0.75, shown));
      mood.air.value.set(0.17 * alive * curtain(ms), 0.022 * alive * calendar(ms));
      const [x = 0, y = 0, z = 0] = stance.foldedAt;
      shade.visible = towel === 'aside';
      shade.position.set(x, 0.561, -y);
      shade.rotation.z = 0.3;
      shade.material.opacity = 0.5 * smooth(0.66, 0.6, z);
      if (!quiet) mood.shift.value.set(((step % 3) - 1) * 0.012, ((step % 2) - 0.5) * 0.014);
      if (sun.current && sky.current) {
        sun.current.color.lerpColors(SUN.low, SUN.high, shown);
        // Softer while he is wary: the dim light has no hard edges.
        sun.current.shadow.intensity = between(0.55, 0.85, shown);
        sun.current.intensity = between(1.35, 3.6, shown);
        sky.current.color.lerpColors(SKY.low, SKY.high, shown);
        sky.current.groundColor.lerpColors(GROUND.low, GROUND.high, shown);
        sky.current.intensity = between(1.15, 2.3, shown);
      }
      outside.lerpColors(DAY.low, DAY.high, shown);
      gl.toneMappingExposure = 2 ** between(0.3, 0.12, shown);
      gl.info.reset();
      if (high) {
        // The room alone, softened as a picture. Then he, sharp, in front of and behind the same things as before.
        const wide = wideness(screen.current.width, screen.current.height);
        const far = camera.position.distanceTo(HIM);
        mood.sharp.value.set(far + 0.35, far + 2);
        joshi.scene.visible = false;
        gl.render(scene, camera);
        focus.soften(gl, between(0.0075, 0.0028, wide));
        joshi.scene.visible = true;
        room.scene.visible = false;
        scene.background = null;
        gl.autoClear = false;
      } else mood.sharp.value.set(0, 0);
      gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
      if (high) {
        room.scene.visible = true;
        scene.background = outside;
        gl.autoClear = true;
      }
      redraw.current = false;
      drawn++;
    };

    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (lastTick) longest = Math.max(longest, now - lastTick);
      lastTick = now;
      ready++;
      const better = judge?.frame(now);
      if (better) reports.current.onLevel?.(better);
      const next = target.current;
      if (next.beside !== asked.beside) {
        if (still) {
          draw(now);
          fadeFromCopy(canvas);
          redraw.current = true;
        }
        asked = { ...asked, beside: next.beside };
        downFrom = down;
        sank = still ? now - SITS_DOWN : now;
      }
      if (next.whole !== asked.whole) {
        if (still) {
          draw(now);
          fadeFromCopy(canvas);
        }
        asked = { ...asked, whole: next.whole };
        awayFrom = away.current;
        stepped = still ? now - SITS_DOWN : now;
      }
      const place = asked.whole ? 1 : 0;
      if (away.current !== place) {
        away.current = between(awayFrom, place, smooth(0, 1, (now - stepped) / SITS_DOWN));
        frame(camera as PerspectiveCamera, screen.current, away.current);
        redraw.current = true;
      }
      const sinks = now - sank < SITS_DOWN || down !== (asked.beside ? 1 : 0);
      if (sinks) down = between(downFrom, asked.beside ? 1 : 0, Math.min(1, (now - sank) / SITS_DOWN));
      if (next.cue !== asked.cue) report(next.cue);
      if (next.warmth !== to || next.cue !== asked.cue || next.turn !== asked.turn) {
        // Reduced motion: no movement, only a short fade from the old picture to the new one.
        if (still) {
          draw(now);
          fadeFromCopy(canvas);
          shown = next.warmth;
          redraw.current = true;
        }
        // Without a cue his trust says how he sits, so a new trust is a new pose.
        if (next.cue !== asked.cue || next.turn !== asked.turn || next.cue === undefined)
          actor.cue(next.cue, now, next.warmth, still);
        asked = next;
        from = shown;
        to = next.warmth;
        started = now;
      }
      if (still && !redraw.current && actor.ended(now)) {
        draw(now);
        fadeFromCopy(canvas);
        actor.rest();
        redraw.current = true;
      }
      const moving = shown !== to;
      if (moving) {
        const part = smooth(0, TIME.mood, now - started);
        shown = part >= 1 ? to : between(from, to, part);
      }
      // Camera and light move smoothly. While he only breathes and blinks, 12 pictures
      // a second are enough and spare the battery.
      const busy = sinks || actor.moves(now) || (actor.glances(now) && glancing(now, shown));
      if (always || judge?.trying || moving || redraw.current || (!still && (busy || poseStep(now) !== lastStep)))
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
      judge?.again();
      drawn = ready = longest = 0;
      redraw.current = true;
    };
    const lost = () => reports.current.onLost?.();
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', back);
    request = requestAnimationFrame((now) => {
      report(asked.cue);
      if (hold) {
        actor.cue(hold.from, now - hold.ms, shown);
        actor.cue(asked.cue, now - hold.ms, shown);
      } else actor.cue(asked.cue, now, shown);
      draw(now);
      reports.current.onReady?.();
      if (hold) return;
      request = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(request);
      focus.dispose();
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', back);
    };
  }, [gl, scene, camera, mood, figure, shade, still, always, wary, trusting, judge, joshi, room]);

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
        // One picture may be drawn in two parts. The counts are for the whole.
        gl.info.autoReset = false;
      }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Suspense fallback={null}>
        <Stage {...props} />
      </Suspense>
    </Canvas>
  );
}
