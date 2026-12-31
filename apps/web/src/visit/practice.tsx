'use client';
import { type ControlName, control } from '@caresim/copilot';
import { Room, warmthOf } from '@caresim/scene';
import { BodyCue, Button, DemoLabel, LightbulbIcon, SpokenLine } from '@caresim/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { useSettings } from '../api/settings.ts';
import { WithoutAi } from '../guest/without-ai.tsx';
import { Break } from './break.tsx';
import { Leave } from './leave.tsx';
import { PATIENCE, useFreeOfKeyboard, usePassed, useTouched, useWide } from './moments.ts';
import { SayIt, useWordsToSay } from './say-it.tsx';
import { cameDownAt, lineOf, nameOf, whoOf } from './scene.ts';
import { TopControls } from './top-controls.tsx';
import { type Here, isOver, isResting, type Trouble, type Visit } from './visit.ts';
import { useWayOut } from './way-out.ts';

const WAITS = [PATIENCE.looksDown, PATIENCE.tellsWhy, PATIENCE.tryAgain];
const HOLDS = [PATIENCE.lightHolds];

type PracticeProps = {
  now: Here;
  visit: Visit;
  /** It is over, and the light has been seen. */
  onOver: () => void;
  /** "A real person needs help now". */
  onHelp: () => void;
};

/**
 * A visit while it goes on: the screens Practice, PracticeThinking, PracticeTrust, PracticeLevel, PracticeType,
 * PracticeIndependent and PracticeLaptop. All his words and what his body does stand here as plain text, so nothing is
 * lost without the room, the sound or the eyes for it (INV-19).
 */
export function Practice({ now, visit, onOver, onHelp }: PracticeProps) {
  const { attempt, saying } = now;
  const { language } = attempt;
  const t = useTranslations('practice');
  const general = useTranslations('trouble');
  const wide = useWide();
  const free = useFreeOfKeyboard();
  const touched = useTouched();
  const { settings } = useMe();
  const { change } = useSettings();
  const words = useWordsToSay(visit, now.back);
  const { leave, isLeaving } = useLeave(visit, useWayOut(attempt).href);
  const [typing, setTyping] = useState(false);
  const openField = useCallback(() => setTyping(true), []);
  const closeField = useCallback(() => setTyping(false), []);

  const [name, who, line] = [nameOf(attempt), whoOf(attempt), lineOf(attempt)];
  // Only words are answered. A movement is seen at once, and he says nothing to it.
  const isThinking = saying?.said.text !== undefined;
  const waited = usePassed(isThinking ? saying.said : undefined, WAITS);
  const over = isOver(attempt);
  const held = usePassed(over || undefined, HOLDS);
  const isEnded = over && held > 0;
  useEffect(() => {
    if (isEnded) onOver();
  }, [isEnded, onOver]);
  const [asked, setAsked] = useState(false);
  const stay = useCallback(() => setAsked(false), []);
  // Leaving begins a break too. Until they are gone, the page they pressed on stays.
  const asks = asked && !over && (isLeaving || !isResting(now));
  const rests = !over && !asks && isResting(now);
  const root = useBackTo(asks ? 'practice.leave' : rests ? 'practice.break' : undefined);

  // A line that was there when the page opened does not come in once more.
  const [first] = useState(line.key);
  // They may stand up again whenever they like. That changes nothing for him, only the view.
  const [stoodUpAt, setStoodUpAt] = useState(0);
  const beside = cameDownAt(now) > stoodUpAt;

  const nudge = useNudge(now, words.text, rests || asks || over);
  const looksDown = isThinking && waited > 0;
  const description = looksDown ? t('looksDown', { name }) : (nudge?.description ?? attempt.description);
  const cue = looksDown ? 'looks_down' : (nudge?.cue ?? attempt.cue);
  const spokenIn = looksDown ? undefined : language;

  const comeDown = (source: 'button' | 'key') => {
    if (!beside && !isThinking && !over && !rests) void words.move({ event: 'came_to_level', source });
  };
  const rest = () => {
    closeField();
    void visit.rest();
  };
  const isTyping = typing && !wide && !rests && !over;
  const why = isThinking ? whyItTakesLong(saying.trouble, waited) : undefined;
  // A guest need not wait for an AI: the same scene can be had without one (SDD 12.6).
  const isStuck =
    attempt.kind === 'demo' &&
    waited > 0 &&
    isThinking &&
    (saying.trouble === 'usedUp' || saying.trouble === 'aiFails');
  const told = (
    <div className="visit-told">
      <p className="small" role="status">
        {why && t(why)}
      </p>
      {why === 'moment' && saying?.trouble === 'aiFails' && waited >= WAITS.length && (
        <Button control={control('practice.again')} kind="text" label={general('tryAgain')} onClick={visit.tryNow} />
      )}
      {isStuck && <WithoutAi kind="text" />}
    </div>
  );
  return (
    <div
      ref={root}
      className="visit wall"
      data-view={wide ? 'wide' : isTyping ? 'typing' : 'talking'}
      data-cramped={isTyping && free ? '' : undefined}
      style={free && { top: free.top, height: free.height, bottom: 'auto' }}
    >
      <Keys onBreak={rest} onComeDown={() => comeDown('key')} off={rests || asks || over} />
      <h1 className="sr-only" lang={language}>
        {name}
      </h1>
      <div className="visit-room">
        <Room
          home={attempt.scene.room}
          warmth={warmthOf(attempt.mood)}
          cue={cue}
          turn={line.key}
          describe={description}
          lang={spokenIn}
          level={settings.sceneLevel}
          sound={settings.sound && touched && !rests}
          beside={beside}
        />
      </div>
      {rests ? (
        <Break
          attempt={attempt}
          told={told}
          isLeaving={isLeaving}
          onGoBack={() => {
            if (isLeaving) return;
            stay();
            void visit.goBack();
          }}
          onStop={() => void (isLeaving || leave())}
          onHelp={onHelp}
        />
      ) : asks ? (
        <Leave {...{ now, visit, isLeaving }} onKeep={() => void leave()} onGoBack={stay} onFinished={onOver} />
      ) : (
        <>
          {!isTyping && (
            <TopControls
              who={who}
              onLeave={() => setAsked(true)}
              sound={settings.sound}
              onSound={() => change({ sound: !settings.sound })}
              beside={beside}
              onComeDown={() => comeDown('button')}
              onStandUp={() => setStoodUpAt(attempt.n)}
              isThinking={isThinking || over}
            />
          )}
          <div className="visit-words">
            {/* In the order in which they are read out: what his body does, and then what he says. */}
            <div className="visit-below">
              <div className={isTyping ? 'sr-only' : 'visit-cue'} lang={spokenIn}>
                <BodyCue>{description}</BodyCue>
              </div>
              {isThinking && !isTyping && (
                <p className="mine soft" lang={language}>
                  {saying.said.text}
                </p>
              )}
              {!isThinking && !isTyping && attempt.hint && <Hint language={language}>{attempt.hint}</Hint>}
              {!isTyping && told}
              {!isTyping && <DemoLabel />}
            </div>
            <div className="visit-strip" aria-live="polite">
              {!isThinking && (
                <SpokenLine
                  key={line.key}
                  who={line.who}
                  words={line.words}
                  lang={line.lang}
                  turn={line.n}
                  arriving={line.key !== first}
                />
              )}
            </div>
          </div>
          <SayIt
            words={words}
            who={who}
            language={language}
            wide={wide}
            typing={isTyping}
            onType={openField}
            onSaid={closeField}
            onClose={closeField}
            onBreak={rest}
            wait={isThinking || over}
            told={told}
          />
        </>
      )}
    </div>
  );
}

/** Once a sheet closes, whoever uses a keyboard or a screen reader is back at the button that opened it. */
function useBackTo(opener: ControlName | undefined) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef(opener);
  useEffect(() => {
    if (!opener && last.current) root.current?.querySelector<HTMLElement>(`[data-control="${last.current}"]`)?.focus();
    last.current = opener;
  }, [opener]);
  return root;
}

/** Leaving stops the time first, so that the visit waits for them (Screens, Leave: "Keep my place"). */
function useLeave(visit: Visit, wayOut: string) {
  const router = useRouter();
  const [isLeaving, setLeaving] = useState(false);
  const hasAsked = useRef(false);
  const leave = async () => {
    const home = () => router.push(wayOut);
    // The second time they mean it, whatever is not saved yet.
    if (hasAsked.current) return home();
    hasAsked.current = true;
    setLeaving(true);
    await Promise.race([visit.rest(), new Promise((later) => setTimeout(later, PATIENCE.toLeave))]);
    const now = visit.now();
    // Without a network the break stays on the page, and says why. Else their words could be lost.
    if (now.at === 'here' && !isOver(now.attempt) && (now.attempt.status !== 'paused' || now.saying)) setLeaving(false);
    else home();
  };
  return { leave, isLeaving };
}

/** B for a break and the arrow down for his level (Screens, PracticeLaptop), but never for somebody who is typing. */
function Keys({ onBreak, onComeDown, off }: { onBreak: () => void; onComeDown: () => void; off: boolean }) {
  const latest = useRef({ onBreak, onComeDown, off });
  latest.current = { onBreak, onComeDown, off };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const { off, onBreak, onComeDown } = latest.current;
      if (off || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const field = event.target instanceof Element ? event.target.closest('input, textarea, select') : null;
      if (event.key === 'ArrowDown') {
        // In an empty field of one line this key has no other work, and on a laptop one is nearly always in it.
        if (field && !(field instanceof HTMLInputElement && field.value === '')) return;
        event.preventDefault();
        onComeDown();
      } else if (event.key.toLowerCase() === 'b' && !field) {
        event.preventDefault();
        onBreak();
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  return null;
}

function Hint({ language, children }: { language: string; children: string }) {
  const t = useTranslations('practice');
  return (
    <p className="small soft visit-hint">
      <LightbulbIcon />
      <span>
        {t('hint')} <span lang={language}>{children}</span>
      </span>
    </p>
  );
}

/** Never a spinner: somebody who thinks, or the truth (SDD 19). */
function whyItTakesLong(trouble: Trouble | undefined, waited: number) {
  return trouble && trouble !== 'aiFails' ? trouble : waited > 1 ? 'moment' : undefined;
}

/**
 * Nobody has said or typed anything for a while: he moves, and never speaks (SDD 8). Once in each turn, and nothing of it
 * is saved.
 */
function useNudge({ attempt: { n, nudge }, saying }: Here, draft: string, off: boolean) {
  const [moved, setMoved] = useState<number>();
  const isQuiet = !off && !saying;
  // Typing is not silence, so it starts the time again.
  const typed = useRef(draft);
  typed.current = draft;
  useEffect(() => {
    if (!isQuiet || !nudge || moved === n) return;
    let [last, since] = [typed.current, Date.now()];
    const timer = setInterval(() => {
      if (typed.current !== last || document.hidden) [last, since] = [typed.current, Date.now()];
      else if (Date.now() - since >= nudge.afterMs) setMoved(n);
    }, PATIENCE.looksAgain);
    return () => clearInterval(timer);
  }, [isQuiet, nudge, n, moved]);
  return moved === n && !saying ? nudge : undefined;
}
