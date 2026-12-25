'use client';
import { Toast as RadixToast } from 'radix-ui';
import { createContext, type PointerEvent, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { Button, type ButtonProps } from './button.tsx';
import { WAIT } from './measures/tokens.ts';
import { useWords } from './words.tsx';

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
