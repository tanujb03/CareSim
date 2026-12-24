'use client';
import { type Load, Room } from '@caresim/scene';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Result, resultOf } from './result.ts';

const DESCRIBE = {
  wary: 'Mr. Joshi sits on his bed, holding a towel to his chest, looking away.',
  looksUp: 'Mr. Joshi sits on his bed and looks up at you. He still holds the towel.',
  trusting: 'Mr. Joshi sits on his bed and looks at you. The towel lies folded on his lap.',
};
const TURN = 4;
/** Three ways to move, to be compared without knowing which is which. */
const WAYS = { A: 24, B: 'every', C: 12 } as const;
type Way = keyof typeof WAYS;

/** The name the browser gives its graphics chip, if it tells. */
function chip() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const name = gl?.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL;
  const text = gl && name ? String(gl.getParameter(name)) : 'not told';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return text;
}

export function RoomTrial(props: { still: boolean; warmth: number; seconds: number; bare: boolean }) {
  const { seconds, bare } = props;
  const [warmth, setWarmth] = useState(props.warmth);
  const [way, setWay] = useState<Way>('A');
  const [still, setStill] = useState(props.still);
  const [load, setLoad] = useState<Load>();
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState<number>();
  const [result, setResult] = useState<Result>();
  const [device, setDevice] = useState('');
  const seen = useRef<Load[]>([]);
  const running = left !== undefined;

  useEffect(() => {
    setDevice(`${chip()}, ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio}`);
  }, []);

  const take = useCallback((next: Load) => {
    setLoad(next);
    seen.current.push(next);
  }, []);

  // One report a second drives the test, so time in the background is not counted.
  useEffect(() => {
    if (!running || !load) return;
    const done = seen.current.length;
    setWarmth(Math.floor(done / TURN) % 2 === 0 ? 1 : 0);
    if (done >= seconds) {
      setResult(resultOf(seen.current));
      setLeft(undefined);
    } else setLeft(seconds - done);
  }, [load, running, seconds]);

  const start = () => {
    seen.current = [];
    setResult(undefined);
    setLeft(seconds);
  };

  return (
    <main className="wall relative flex h-dvh flex-col overflow-hidden" data-ready={still || ready}>
      <div className="relative h-2/3 shrink-0">
        <Room
          level={still ? 'still' : 'moving'}
          warmth={warmth}
          always={running}
          steps={WAYS[way]}
          describe={DESCRIBE}
          onLoad={take}
          onReady={() => setReady(true)}
        />
      </div>
      {!bare && (
        <div className="grid min-h-0 grow content-start gap-3 overflow-y-auto px-4 py-3">
          <label className="grid gap-1">
            <span className="small">Wary to trusting</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.25}
              value={warmth}
              disabled={running}
              onChange={(e) => setWarmth(Number(e.target.value))}
            />
          </label>
          <fieldset className="flex items-center gap-6" disabled={still}>
            <legend className="small">How he moves</legend>
            {(Object.keys(WAYS) as Way[]).map((name) => (
              <label key={name} className="flex min-h-12 min-w-12 items-center gap-2">
                <input type="radio" name="way" checked={way === name} onChange={() => setWay(name)} />
                {name}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="min-h-12 underline" disabled={still || !ready || running} onClick={start}>
              {running ? `Testing: ${left} s left` : `Test for ${seconds} s`}
            </button>
            <button
              type="button"
              className="min-h-12 underline"
              disabled={running}
              onClick={() => {
                setReady(false);
                setLoad(undefined);
                setStill(!still);
              }}
            >
              {still ? 'Show him moving' : 'Show still pictures'}
            </button>
          </div>
          {result && (
            <p role="status" data-result={JSON.stringify(result)}>
              <strong>
                Average {result.average} frames a second, slowest second {result.slowest}
              </strong>
              . First 30 s: {result.start}. Last 30 s: {result.end}. Under 30 in {result.under30} of {result.seconds}{' '}
              seconds. Longest wait {result.longestWait} ms.
            </p>
          )}
          {!still && load && (
            <p className="small" data-load={JSON.stringify(load)}>
              {load.ready} frames a second possible, {load.drawn} drawn. {load.drawCalls} draw calls, {load.triangles}{' '}
              triangles, about {load.graphicsMB} MB of graphics memory.
            </p>
          )}
          {!still && !ready && (
            <p>No 3D yet. If this stays, this browser cannot show it, and the still picture is right.</p>
          )}
          <p className="small soft">{device}</p>
        </div>
      )}
    </main>
  );
}
