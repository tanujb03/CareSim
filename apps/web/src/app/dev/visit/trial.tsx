'use client';
import { LANGUAGES } from '@caresim/lang';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { useSend } from '../../../api/data.ts';
import { newId } from '../../../api/new-id.ts';
import { SignedIn } from '../../../shell/signed-in.tsx';
import { deviceKeys } from '../../../visit/device-keys.ts';
import { Said } from '../../../visit/said.tsx';
import { useVisit } from '../../../visit/use-visit.ts';
import type { Here, Visit } from '../../../visit/visit.ts';
import { VisitFrame } from '../../../visit/visit-frame.tsx';

export function VisitTrial() {
  const id = useSearchParams().get('id');
  return (
    <SignedIn>
      {() => <main className="wall flex min-h-dvh flex-col">{id ? <Open id={id} /> : <Begin />}</main>}
    </SignedIn>
  );
}

function Open({ id }: { id: string }) {
  const { standing, visit } = useVisit(id);
  return (
    <VisitFrame standing={standing} visit={visit}>
      {(now) => <Talk now={now} visit={visit} />}
    </VisitFrame>
  );
}

function Begin() {
  const send = useSend();
  const router = useRouter();
  const asked = useSearchParams().get('language');
  const language = LANGUAGES.find((one) => one === asked) ?? 'en';
  const [scenarioId, setScenario] = useState('');
  const [problem, setProblem] = useState('');
  const begin = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const started = await send('attempts.start', { body: { id: newId(), kind: 'free', language, scenarioId } });
      deviceKeys.keep(started.id, started);
      router.replace(`/dev/visit?id=${started.id}`);
    } catch (error) {
      setProblem(String(error));
    }
  };
  return (
    <form className="grid justify-items-start gap-4 px-4 pt-6" onSubmit={begin}>
      <label>
        ID of a published scenario <input value={scenarioId} onChange={(e) => setScenario(e.target.value)} />
      </label>
      <button type="submit" className="min-h-12 underline">
        Begin
      </button>
      {problem && <p role="alert">{problem}</p>}
    </form>
  );
}

function Talk({ now: { attempt, saying }, visit }: { now: Here; visit: Visit }) {
  const [text, setText] = useState('');
  const [state, setState] = useState('quiet');
  const say = async (event: FormEvent) => {
    event.preventDefault();
    setState('waiting');
    try {
      await visit.say({ text, input: 'text' });
      setText('');
      setState('quiet');
    } catch (error) {
      setState(String(error));
    }
  };
  return (
    <>
      <p className="px-4 pt-6">
        Turn {attempt.n}, {attempt.status}. <output>{saying?.trouble ?? state}</output>
      </p>
      <Said attempt={attempt} />
      <form className="grid justify-items-start gap-4 px-4" onSubmit={say}>
        <label>
          What you say <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button type="submit" className="min-h-12 underline">
          Say it
        </button>
      </form>
    </>
  );
}
