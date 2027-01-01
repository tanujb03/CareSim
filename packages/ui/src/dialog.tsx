'use client';
import { Dialog as RadixDialog } from 'radix-ui';
import { type ReactNode, useRef } from 'react';
import { Button, type ButtonProps } from './button.tsx';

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

interface BoxProps {
  title: ReactNode;
  says: ReactNode;
  children?: ReactNode;
  acts: ReactNode;
  once?: boolean;
  returnTo?: (() => HTMLElement | null | undefined) | undefined;
}

function Box({ title, says, children, acts, once = false, returnTo }: BoxProps) {
  const box = useRef<HTMLDivElement>(null);
  return (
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
        onInteractOutside={(e) => once && e.preventDefault()}
        onEscapeKeyDown={(e) => once && e.preventDefault()}
        onCloseAutoFocus={(e) => {
          if (!returnTo) return;
          e.preventDefault();
          returnTo()?.focus();
        }}
      >
        <RadixDialog.Title className={once ? 'title' : 'heading'}>{title}</RadixDialog.Title>
        {once && children}
        <RadixDialog.Description>{says}</RadixDialog.Description>
        {!once && children}
        <div className="acts">{acts}</div>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

/** Only for the actions of design section 14.5, which need a person's click. */
export function Dialog({ opener, title, children, confirm, keep }: DialogProps) {
  const acts = (
    <>
      <RadixDialog.Close asChild>
        <Button {...confirm} />
      </RadixDialog.Close>
      <RadixDialog.Close asChild>
        <Button kind="paper" {...keep} />
      </RadixDialog.Close>
    </>
  );
  return (
    <RadixDialog.Root>
      <RadixDialog.Trigger asChild>
        <Button {...opener} />
      </RadixDialog.Trigger>
      <Box title={title} says={children} acts={acts} />
    </RadixDialog.Root>
  );
}

export interface OpenDialogProps extends BoxProps {
  /** Esc, or a press outside it. */
  onClose: () => void;
  /** What stands between the sentence and the buttons, such as a choice. With "once" it comes before the sentence. */
  children?: ReactNode;
  /** The buttons. They do not close it by themselves, so what went wrong can be said here. */
  acts: ReactNode;
  /** It shows something that is seen only once. Only its buttons close it, not Esc or a press outside. */
  once?: boolean;
  /** Where the focus goes when it closes. */
  returnTo?: (() => HTMLElement | null | undefined) | undefined;
}

/** The same box, open for as long as the page shows it: for one that a menu opens, or that waits for an answer. */
export function OpenDialog({ onClose, ...box }: OpenDialogProps) {
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Box {...box} />
    </RadixDialog.Root>
  );
}
