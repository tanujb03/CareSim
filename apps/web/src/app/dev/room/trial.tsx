'use client';
import { type Choice, GESTURES, type Load, POSES, Room } from '@caresim/scene';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Result, resultOf } from './result.ts';

const TURN = 4;

/** The name the browser gives its graphics chip, if it tells. */
function chip() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const name = gl?.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL;
  const text = gl && name ? String(gl.getParameter(name)) : 'not told';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return text;
}

interface TrialProps {
  level: Choice;
  home: string | undefined;
  words: string | undefined;
  beside: boolean;
  whole: boolean;
  warmth: number;
  cue: string | undefined;
  stop: { from: string; ms: number } | undefined;
  seconds: number;
  bare: boolean;
}

export function RoomTrial(props: TrialProps) {
  const { seconds, bare } = props;
  const [warmth, setWarmth] = useState(props.warmth);
  const [cue, setCue] = useState(props.cue);
  const [turn, setTurn] = useState(0);
  const [sound, setSound] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [beside, setBeside] = useState(props.beside);
  const [level, setLevel] = useState(props.level);
  const still = level === 'low' || props.home !== undefined;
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

  // As on the screen "Practice: at his level": the arrow down key. Not while a list or the slider has it.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.target !== document.body) return;
      if (e.key === 'ArrowDown') setBeside(true);
      if (e.key === 'ArrowUp') setBeside(false);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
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
      <div className={`relative shrink-0 ${bare ? 'h-full' : 'h-2/3'}`}>
        <Room
          level={level}
          home={props.home}
          warmth={warmth}
          cue={cue}
          turn={turn}
          sound={sound}
          speaking={speaking}
          beside={beside}
          whole={props.whole}
          stop={props.stop}
          always={running}
          describe={
            props.home
              ? (props.words ?? 'Meera holds out the strip of tablets to you.')
              : `Mr. Joshi: ${cue ?? 'as his trust says'}`
          }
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
          <label className="grid gap-1">
            <span className="small">What his body does</span>
            <select
              className="min-h-12"
              value={cue ?? ''}
              disabled={running}
              onChange={(e) => {
                setCue(e.target.value || undefined);
                setTurn(turn + 1);
              }}
            >
              <option value="">as his trust says</option>
              {[...POSES, ...Object.keys(GESTURES)].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              className="min-h-12 underline"
              disabled={!cue || running}
              onClick={() => setTurn(turn + 1)}
            >
              Once more
            </button>
            <button type="button" className="min-h-12 underline" onClick={() => setBeside(!beside)}>
              {beside ? 'Stand up' : 'Come down to his level'}
            </button>
            <button type="button" className="min-h-12 underline" aria-pressed={sound} onClick={() => setSound(!sound)}>
              {sound ? 'Sound off' : 'Sound on'}
            </button>
            <button
              type="button"
              className="min-h-12 underline"
              aria-pressed={speaking}
              onClick={() => setSpeaking(!speaking)}
            >
              {speaking ? 'He has spoken' : 'He speaks'}
            </button>
            <button type="button" className="min-h-12 underline" disabled={still || !ready || running} onClick={start}>
              {running ? `Testing: ${left} s left` : `Test for ${seconds} s`}
            </button>
            <label>
              <span className="small">Room quality </span>
              <select
                className="min-h-12"
                value={level}
                disabled={running}
                onChange={(e) => {
                  setReady(false);
                  setLoad(undefined);
                  setLevel(e.target.value as Choice);
                }}
              >
                {['auto', 'high', 'medium', 'low'].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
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
