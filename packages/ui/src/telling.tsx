'use client';
import { Dialog as RadixDialog, Toast as RadixToast } from 'radix-ui';
import {
  type ComponentType,
  createContext,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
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

export interface DialogProps {
  /** The button that opens it. Focus goes back there when it closes. */
  opener: ButtonProps;
  /** The question, with the name of the thing. */
  title: string;
  /** What will be different afterwards. */
  children: ReactNode;
  /** Repeats the verb. Never "Yes" or "OK". */
  confirm: ButtonProps;
  /** Says what stays as it is. Never "Cancel". */
  keep: ButtonProps;
}

/** Only for the actions of design section 14.5, which need a person's click. */
export function Dialog({ opener, title, children, confirm, keep }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <RadixDialog.Root>
      <RadixDialog.Trigger asChild>
        <Button {...opener} />
      </RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="veil" />
        <RadixDialog.Content
          ref={box}
          className="dialog"
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            // The question first. A second Enter must not answer it.
            e.preventDefault();
            box.current?.focus();
          }}
        >
          <RadixDialog.Title className="heading">{title}</RadixDialog.Title>
          <RadixDialog.Description>{children}</RadixDialog.Description>
          <div className="acts">
            <RadixDialog.Close asChild>
              <Button {...confirm} />
            </RadixDialog.Close>
            <RadixDialog.Close asChild>
              <Button kind="paper" {...keep} />
            </RadixDialog.Close>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export interface ToastMessage {
  /** The same verb as the button: "Publish", then "Published". */
  text: string;
  action?: ButtonProps;
}

const Toasts = createContext<((message: ToastMessage) => void) | null>(null);

/** Confirms something finished. Stays 6 seconds, or while touched or focused. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const say = useWords();
  const [shown, setShown] = useState<(ToastMessage & { id: number }) | null>(null);
  const next = useRef(0);
  const show = useCallback((message: ToastMessage) => {
    next.current += 1;
    setShown({ ...message, id: next.current });
  }, []);
  return (
    <Toasts value={show}>
      <RadixToast.Provider duration={WAIT.toast} label={say('toast.region')} swipeDirection="left">
        {children}
        {shown && (
          <RadixToast.Root
            key={shown.id}
            className="toast"
            onOpenChange={(open) => !open && setShown(null)}
            onPointerDown={keepWhileTouched}
          >
            <RadixToast.Description>{shown.text}</RadixToast.Description>
            {shown.action && (
              <RadixToast.Action asChild altText={shown.action.label}>
                <Button kind="text" {...shown.action} />
              </RadixToast.Action>
            )}
          </RadixToast.Root>
        )}
        <RadixToast.Viewport className="toasts" label={say('toast.region')} />
      </RadixToast.Provider>
    </Toasts>
  );
}

/** Radix waits while a pointer moves over a toast. A resting finger does not move, so its touch is passed on as that. */
function keepWhileTouched(e: PointerEvent<HTMLElement>) {
  e.currentTarget.parentElement?.dispatchEvent(new window.PointerEvent('pointermove', { bubbles: true }));
}

export function useToast(): (message: ToastMessage) => void {
  const show = useContext(Toasts);
  if (!show) throw new Error('Put a ToastProvider around the app');
  return show;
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
