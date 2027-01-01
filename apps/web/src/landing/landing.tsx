'use client';
import './landing.css';
import { control } from '@caresim/copilot';
import { BodyCue, Button, DemoLabel, SpokenLine, TextField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { ALIVE, ME, useFollow, useSend } from '../api/data.ts';
import { markGuest } from './guest.ts';
import { type ReplyName, suggest } from './replies.ts';
import { START } from './start.ts';
import type { Talk, View } from './talk.ts';
import { TheRoom } from './the-room.tsx';

// What nobody needs for the first picture comes with the first press, or later.
const talking = () => import('./talk.ts');
const Over = lazy(() => import('./over.tsx'));

/** The last thing he says can be read before the page goes on. */
const LAST_WORDS = 4000;

/**
 * The landing page (screens Main, LandingPhone, LandingTalk and LandingEnd): his room, he looks up, one line, and one
 * place to answer. The first moment comes from the server as it is seen, so it stands there before any script has run.
 */
export function Landing() {
  const t = useTranslations('landing');
  // Wakes the API (SDD 19). Nobody waits for it: he looks up all the same.
  useQuery(ALIVE);
  const [text, setText] = useState('');
  const [hasBegun, setBegun] = useState(false);
  const { view, begin, say, again } = useTalk();
  const field = useRef<HTMLFormElement>(null);
  const [isAgain, setAgain] = useState(false);
  const line = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The button "Start again" is gone. Whoever uses the keyboard goes on from the first line.
    if (isAgain) line.current?.focus();
    setAgain(false);
  }, [isAgain]);

  const isThinking = view?.saying !== undefined;
  const isBusy = isThinking || view?.isOver === true;
  const tell = (given: Parameters<typeof say>[0]) => {
    if (isBusy) return;
    void say(given);
    // On a phone the keyboard goes, and he can be seen. Elsewhere the next words can be typed at once, also after a press
    // on a suggestion, which is gone by then.
    const isTouched = window.matchMedia('(pointer: coarse)').matches;
    if (!isTouched) field.current?.querySelector('input')?.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const words = text.trim();
    if (!words || isBusy) return;
    setText('');
    tell({ text: words });
  };
  const press = (name: ReplyName) => tell(name === 'sit' ? { reply: name } : { reply: name, text: t(`says.${name}`) });

  if (view && view.at !== 'opening' && view.at !== 'talking')
    return (
      <Suspense fallback={<main className="landing wall" data-theme="day" />}>
        <Over
          view={view}
          onAgain={() => {
            again();
            setBegun(false);
            window.scrollTo(0, 0);
            setAgain(true);
          }}
        />
      </Suspense>
    );

  const isTalking = view?.at === 'talking';
  // The room shows him looking up at once. In the scene he only does that once he has said why.
  const seen = view?.now ?? { ...START, description: t('room') };
  return (
    // Always by day: it is morning in his room, whatever the light where somebody reads this.
    <main className="landing wall" data-theme="day" data-at={view?.at ?? 'opening'}>
      <header className="landing-top">
        {isTalking ? (
          <p className="cam landing-left">
            <i aria-hidden="true" />
            {t('left', { count: view.left })}
          </p>
        ) : (
          <>
            <span className="landing-brand">{t('brand')}</span>
            <nav className="landing-ways">
              <span className="wide-only">
                <Button control={control('landing.around')} kind="text" label={t('aroundFirst')} href="/look-around" />
              </span>
              <Button control={control('landing.signIn')} kind="paper" label={t('signIn')} href="/sign-in" />
            </nav>
          </>
        )}
      </header>
      <div className="landing-scene">
        <TheRoom now={seen} turn={view?.line?.n ?? 0} isBeside={view?.isBeside ?? false} isNear={isTalking} />
        {isTalking && (
          <div className="landing-said" data-private="">
            <div aria-live="polite">
              {view.line && !isThinking && (
                <SpokenLine
                  key={view.line.n}
                  who={t('him')}
                  words={view.line.text}
                  lang={view.line.language}
                  turn={view.line.n}
                  arriving
                />
              )}
            </div>
            {view.saying?.text && (
              <p className="mine" lang={view.saying.reply ? 'en' : view.language}>
                {view.saying.text}
              </p>
            )}
            {view.now && (
              <div lang={view.language}>
                <BodyCue>{view.now.description}</BodyCue>
              </div>
            )}
          </div>
        )}
      </div>
      <section className="landing-bar dado">
        {isTalking ? (
          <h1 className="sr-only">{t('him')}</h1>
        ) : (
          <h1 ref={line} tabIndex={-1} className="sign landing-line">
            {t('line')}
          </h1>
        )}
        <form
          ref={field}
          className="landing-say"
          onSubmit={submit}
          onFocus={() => {
            begin();
            setBegun(true);
          }}
          noValidate
        >
          <div className="landing-words">
            <TextField
              control={control('landing.words')}
              label={t('what')}
              placeholder={t('now')}
              autoComplete="off"
              value={text}
              onChange={setText}
            />
            <Button control={control('landing.say')} kind="chalk" type="submit" label={t('say')} />
          </div>
          {hasBegun && !view?.isOver && (
            <div className="landing-try">
              <span className="small soft">{t('orTry')}</span>
              {suggest(view?.now ?? { mood: START.mood, cue: 'wary', description: '' }, view?.used ?? []).map(
                (name) => (
                  <Button
                    key={name}
                    control={control('landing.reply', name)}
                    kind="paper"
                    label={t(`try.${name}`)}
                    onClick={() => press(name)}
                  />
                ),
              )}
            </div>
          )}
          {!isTalking && <p className="small soft">{t('languages')}</p>}
          <DemoLabel />
        </form>
      </section>
    </main>
  );
}

/** One talk after the other. The first press of a visitor makes a guest of them, and nothing before it (Screens, Main). */
function useTalk() {
  const data = useQueryClient();
  const send = useSend();
  const follow = useFollow();
  const [view, setView] = useState<View>();
  const talk = useRef<Promise<Talk>>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const begin = useCallback(() => {
    talk.current ??= talking().then(({ createTalk }) =>
      createTalk({
        ...{ send, follow, show: setView },
        async enter() {
          const me = await call('auth.guest', {});
          data.setQueryData(ME.queryKey, me);
          markGuest();
          return me;
        },
      }),
    );
    // Without a network even the page's own script does not come. The next press asks for it again.
    talk.current.catch(() => {
      talk.current = undefined;
    });
    return talk.current;
  }, [data, send, follow]);

  const say = useCallback(
    async (given: Parameters<Talk['say']>[0]) => {
      const one = await begin();
      if (await one.say(given)) timer.current = setTimeout(() => void one.finish(), LAST_WORDS);
    },
    [begin],
  );
  const again = useCallback(() => {
    talk.current?.then((one) => one.leave());
    talk.current = undefined;
    setView(undefined);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      talk.current?.then((one) => one.leave()).catch(() => {});
    },
    [],
  );
  return { view, begin, say, again };
}
