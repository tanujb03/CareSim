'use client';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { Button, type ButtonProps } from './button.tsx';
import { classes } from './classes.ts';
import { TriangleAlertIcon } from './icons.ts';
import { WAIT } from './measures/tokens.ts';
import { useWords } from './words.tsx';

export interface NoticeProps {
  /** What happened. */
  title: string;
  /** What to do. */
  children: ReactNode;
  /** Red, only for safety. Being offline is not a danger. */
  safety?: boolean;
  icon?: ComponentType;
  action?: ButtonProps;
}

/** Something the person must know now, in the place it matters. */
export function Notice({ title, children, safety = false, icon, action }: NoticeProps) {
  const Icon = icon ?? TriangleAlertIcon;
  return (
    <div className={classes('notice', safety && 'notice--safety')} role={safety ? 'alert' : 'status'}>
      <Icon />
      <p>
        <strong>{title}</strong>
        <br />
        {children}
      </p>
      {action && <Button kind="paper" {...action} />}
    </div>
  );
}

/** Always visible where an unreviewed scenario is shown (INV-20). */
export function DemoLabel() {
  return <p className="demo-label">{useWords()('notice.demo')}</p>;
}

export interface WaitingProps {
  /** What is being waited for. */
  what: string;
  /** How long it takes. Said after 10 seconds. */
  howLong?: string;
  /** Working screens use the sentence alone. */
  work?: boolean;
}

/** Nothing for a second, then a lamp and a sentence, and after ten seconds also how long. */
export function Waiting({ what, howLong, work = false }: WaitingProps) {
  const [stage, setStage] = useState<'nothing' | 'lamp' | 'long'>('nothing');
  useEffect(() => {
    const lamp = setTimeout(() => setStage('lamp'), WAIT.lamp);
    const long = setTimeout(() => setStage('long'), WAIT.howLong);
    return () => {
      clearTimeout(lamp);
      clearTimeout(long);
    };
  }, []);
  // The status is there from the start, so that a screen reader notices when words arrive in it.
  return (
    <div className="waiting" role="status">
      {stage !== 'nothing' && (
        <>
          {!work && <span className="clay diya" />}
          <p className={work ? 'work' : 'body'}>{stage === 'long' && howLong ? `${what} ${howLong}` : what}</p>
        </>
      )}
    </div>
  );
}
