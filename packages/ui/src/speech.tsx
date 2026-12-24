'use client';
import { useEffect, useState } from 'react';
import { Button } from './button.tsx';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';
import { Menu } from './menu.tsx';
import { useWords } from './words.tsx';

export interface SpokenLineProps {
  who: string;
  /** Exactly what was said. */
  words: string;
  /** hi, hi-Latn, mr or en: it chooses the letters, and the voice of a screen reader. */
  lang: string;
  /** Counts the lines, so that the strips tilt one way and then the other. Left out in a list: no tilt. */
  turn?: number;
  /** Slides in from his side, once. */
  arriving?: boolean;
}

/** What the patient says, on a strip of paper. */
export function SpokenLine({ who, words, lang, turn, arriving = false }: SpokenLineProps) {
  const tilt = turn !== undefined && (turn % 2 ? 'line--left' : 'line--right');
  return (
    <div className={classes('paper line', tilt, arriving && 'line--arriving')}>
      <span className="who">{who}</span>
      <p className="spoken" lang={lang}>
        {words}
      </p>
    </div>
  );
}

/** What his body does, in words. Always shown, with or without the 3D room (INV-19). */
export function BodyCue({ children }: { children: string }) {
  // The words come a moment after their place, or screen readers would not notice them arrive.
  const [cue, setCue] = useState('');
  useEffect(() => setCue(children), [children]);
  return (
    <p className="cue" role="status">
      {cue}
    </p>
  );
}

export interface HeardWord {
  text: string;
  /** Other hearings of a word the app was unsure of. */
  others?: string[];
}

export interface YourWordsProps {
  words: HeardWord[];
  lang: string;
  controls: { word: Control; fix: Control; hold: Control };
  /** One correction is allowed. After it, nothing here can be changed. */
  corrected: boolean;
  /** A word was swapped for another hearing. */
  onSwap: (index: number, text: string) => void;
  /** The person wants to type it instead. */
  onFix: () => void;
  /** Seconds until it sends itself. Left out when it does not, or when it is held. */
  sendingIn?: number;
  onHold?: () => void;
}

/** What the app heard, before it is sent. Plain letters, no paper: it is not said until it is sent. */
export function YourWords({ words, lang, controls, corrected, onSwap, onFix, sendingIn, onHold }: YourWordsProps) {
  const say = useWords();
  return (
    <fieldset className="heard" aria-label={say('yourWords.region')} onPointerDown={onHold} onFocus={onHold}>
      <p className="mine" lang={lang}>
        {words.map((word, i) => (
          <span key={i}>
            {i > 0 && ' '}
            {word.others?.length && !corrected ? (
              <Unsure
                control={{ ...controls.word, id: `${controls.word.id}.${i + 1}` }}
                word={word.text}
                others={word.others}
                onSwap={(text) => onSwap(i, text)}
              />
            ) : (
              word.text
            )}
          </span>
        ))}
      </p>
      <div className="heard-next">
        {!corrected && <Button control={controls.fix} kind="paper" label={say('yourWords.fix')} onClick={onFix} />}
        {sendingIn !== undefined && (
          <Hold control={controls.hold} label={say('yourWords.sending', { seconds: sendingIn })} onHold={onHold} />
        )}
      </div>
    </fieldset>
  );
}

/** A touch anywhere here holds the sentence. This is the same for a keyboard. */
function Hold({ control, label, onHold }: { control: Control; label: string; onHold: (() => void) | undefined }) {
  const registered = useControl(control, { label, kind: 'button' });
  return (
    <button {...registered} type="button" className="hold" onClick={onHold}>
      {label}
    </button>
  );
}

function Unsure(props: { control: Control; word: string; others: string[]; onSwap: (text: string) => void }) {
  const { control, word, others, onSwap } = props;
  const say = useWords();
  const registered = useControl(control, { label: word, kind: 'button' });
  return (
    <Menu
      label={say('yourWords.otherHearings', { word })}
      items={others.map((text, i) => ({
        label: text,
        control: { ...control, id: `${control.id}.${i + 1}` },
        onChoose: () => onSwap(text),
      }))}
    >
      <button {...registered} type="button" className="unsure">
        {word}
      </button>
    </Menu>
  );
}
