'use client';
import { ScenarioContent } from '@caresim/contracts';
import { useEffect, useRef, useState } from 'react';
import { checkInBackground } from '../../../checker/check.ts';
import type { Checked } from '../../../checker/work.ts';

const LINES = Array.from({ length: 200 }, (_, i) => `Line ${i + 1}, to scroll past while it checks`);

export function CheckerTrial() {
  const [text, setText] = useState('');
  const [situations, setSituations] = useState<number>();
  const [result, setResult] = useState<Checked>();
  const [problem, setProblem] = useState('');
  const running = useRef<AbortController>(undefined);

  useEffect(() => () => running.current?.abort(), []);

  const check = async () => {
    running.current?.abort();
    const stop = new AbortController();
    running.current = stop;
    setResult(undefined);
    setProblem('');
    setSituations(0);
    try {
      const content = ScenarioContent.parse(JSON.parse(text));
      const options = { approved: Object.keys(content.text), signal: stop.signal, onProgress: setSituations };
      setResult(await checkInBackground(content, options));
    } catch (error) {
      // An older check, stopped by a newer one, has nothing to say any more.
      if (running.current === stop) setProblem(stop.signal.aborted ? 'Stopped' : String(error));
    }
  };

  return (
    <main className="wall grid content-start gap-4 px-4 py-6">
      <label className="grid gap-1">
        <span className="small">A scenario, as JSON</span>
        <textarea className="min-h-24" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className="min-h-12 underline" onClick={check}>
          Check
        </button>
        <button type="button" className="min-h-12 underline" onClick={() => running.current?.abort()}>
          Stop
        </button>
        <output data-situations={situations}>{situations === undefined ? '' : `${situations} situations`}</output>
      </div>
      {problem && <p role="alert">{problem}</p>}
      {result && (
        <section data-ms={result.ms}>
          <p>
            Walked {result.size} situations in {result.ms} ms. Not looked at: {result.ignored.join(', ') || 'nothing'}.
          </p>
          <ul>
            {[...result.broken, ...result.findings].map((one) => (
              <li key={JSON.stringify(one)}>{JSON.stringify(one)}</li>
            ))}
          </ul>
        </section>
      )}
      <ul>
        {LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </main>
  );
}
