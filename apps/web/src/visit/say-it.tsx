'use client';
import { LIMITS, masked } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, DemoLabel, TextField } from '@caresim/ui';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useProblem } from '../language/problems.ts';
import type { whoOf } from './scene.ts';
import type { Here, Said, Visit } from './visit.ts';

type Body = NonNullable<Said['body']>[number];

/**
 * What the trainee is about to say. What was said and cannot be saved comes back into the field (`back`): nobody types a
 * sentence twice (INV-08).
 */
export function useWordsToSay(visit: Visit, back: Here['back']) {
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>();
  /** The words that were sent back once, because they seem to hold a real person's number. */
  const [warned, setWarned] = useState<string>();
  const [seen, setSeen] = useState<Here['back']>();
  if (back !== seen) {
    setSeen(back);
    if (back) {
      setError(back.error);
      // What was typed meanwhile stays, after the words that came back.
      setText((since) => [back.text, since].filter(Boolean).join(' '));
    }
  }
  // One after the other: a movement that is still on its way must not swallow the words that come after it.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const next = useCallback(
    (said: Said) => {
      const doing = line.current.then(() => visit.say(said));
      line.current = doing.catch(() => undefined);
      return doing;
    },
    [visit],
  );

  const words = text.trim();
  /** Gives false if nothing was sent: there is something to look at first. */
  const say = (): boolean => {
    setError(undefined);
    if (!words || words.length > LIMITS.turnText) return false;
    if (masked(words) !== words && warned !== words) {
      setWarned(words);
      return false;
    }
    setText('');
    void next({ text: words, input: 'text' });
    return true;
  };
  const type = (now: string) => {
    setText(now);
    setError(undefined);
    if (!now.trim()) visit.dropBack();
  };
  /** Only a movement. If it cannot be sent, he has not seen it, and it can simply be done again. */
  const move = (body: Body) => next({ body: [body] }).catch(() => undefined);
  return {
    text,
    type,
    say,
    move,
    back,
    error,
    isWarned: warned !== undefined && warned === words,
    isTooLong: words.length > LIMITS.turnText,
  };
}

type SayItProps = {
  words: ReturnType<typeof useWordsToSay>;
  who: ReturnType<typeof whoOf>;
  language: string;
  /** On a laptop the field is always there. On a phone it opens. */
  wide: boolean;
  typing: boolean;
  onType: () => void;
  onSaid: () => void;
  onClose: () => void;
  onBreak: () => void;
  /** He is about to answer. One may write on, and send it after that. */
  wait: boolean;
  told: ReactNode;
};

const HELP: Partial<Record<string, 'helpHindi' | 'helpMarathi'>> = {
  hi: 'helpHindi',
  'hi-Latn': 'helpHindi',
  mr: 'helpMarathi',
};

/** The lower edge: how one talks. A voice comes with S5, in the middle of the bar and in place of "Take a break". */
export function SayIt(props: SayItProps) {
  const { words, who, language, wide, typing, onType, onSaid, onClose, onBreak, wait, told } = props;
  const t = useTranslations('practice');
  const talk = useTranslations('ui.talk');
  const general = useTranslations('errors');
  const problem = useProblem();
  const form = useRef<HTMLFormElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const field = () => form.current?.querySelector<HTMLElement>('input, textarea');
  // The field opens because somebody wants to type, and closes with the focus on what opened it.
  const wasTyping = useRef(false);
  useEffect(() => {
    if (typing) field()?.focus();
    else if (wasTyping.current) bar.current?.querySelector('button')?.focus();
    wasTyping.current = typing;
  }, [typing]);
  const { back } = words;
  useEffect(() => {
    if (back) onType();
  }, [back, onType]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (wait) return;
    if (words.say()) onSaid();
    else field()?.focus();
  };
  const wrong = words.isTooLong
    ? general('PAYLOAD_TOO_LARGE')
    : words.isWarned
      ? t('personal')
      : words.error === undefined
        ? undefined
        : problem(words.error);
  const help = HELP[language];
  const input = (
    <TextField
      control={control('practice.words')}
      label={t('what')}
      help={help && !wide ? t(help) : undefined}
      wrong={wrong}
      lang={language}
      {...(wide ? { autoComplete: 'off' } : { rows: 3 })}
      value={words.text}
      onChange={words.type}
    />
  );
  const send = (
    <Button
      control={control('practice.say')}
      kind={wide ? 'chalk' : 'clay'}
      type="submit"
      label={t('say', { who })}
      disabledWhy={wait ? general('TURN_IN_PROGRESS') : undefined}
    />
  );
  if (wide)
    return (
      <form ref={form} className="dado visit-bar visit-bar--wide" onSubmit={submit} noValidate>
        {input}
        {send}
        <Button control={control('practice.break')} kind="paper" label={talk('breakShort')} onClick={onBreak} />
      </form>
    );
  if (!typing)
    return (
      <div ref={bar} className="dado visit-bar">
        <Button control={control('practice.type')} kind="paper" label={talk('type')} onClick={onType} />
        <Button control={control('practice.break')} kind="paper" label={talk('breakShort')} onClick={onBreak} />
      </div>
    );
  return (
    <form
      ref={form}
      className="visit-sheet"
      onSubmit={submit}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      noValidate
    >
      {input}
      {told}
      {send}
      <Button control={control('practice.break')} kind="text" label={talk('break')} onClick={onBreak} />
      <DemoLabel />
    </form>
  );
}
