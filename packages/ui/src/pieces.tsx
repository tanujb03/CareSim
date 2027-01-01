'use client';
import { Dialog as RadixDialog } from 'radix-ui';
import { type ReactNode, useId } from 'react';
import { Button } from './button.tsx';
import { type Control, useControl } from './controls.tsx';
import { SearchIcon } from './icons.ts';
import { useWords } from './words.tsx';

export interface SheetProps {
  open: boolean;
  /** Esc, or a press outside it. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Where the focus goes when it closes. */
  returnTo?: (() => HTMLElement | null | undefined) | undefined;
}

/** Rises over the lower part of a phone screen. */
export function Sheet({ open, onClose, title, children, returnTo }: SheetProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="veil" />
        <RadixDialog.Content
          className="sheet"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            if (!returnTo) return;
            e.preventDefault();
            returnTo()?.focus();
          }}
        >
          <RadixDialog.Title className="title">{title}</RadixDialog.Title>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export interface SearchProps {
  control: Control;
  /** Its spoken name: "Search people". */
  label: string;
  /** What can be searched: "Name, ID or email". */
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

export function Search({ control, label, placeholder, value, onChange }: SearchProps) {
  const id = useId();
  const registered = useControl(control, { label, kind: 'text', value });
  return (
    <div className="search">
      <SearchIcon />
      <label className="vh" htmlFor={id}>
        {label}
      </label>
      <input
        {...registered}
        id={id}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export interface Bar {
  name: string;
  /** How many a trainer has reviewed. */
  reviewed: number;
  /** How many only the AI has read. Never mixed with the others in one number. */
  aiOnly: number;
  total: number;
  /** Shows where the two numbers come from. The name is then the button for it. */
  open?: { control: Control; label: string; onClick: () => void };
}

export function Bars({ bars }: { bars: Bar[] }) {
  const say = useWords();
  const part = (n: number, total: number) => ({ width: `${total ? (100 * n) / total : 0}%` });
  return (
    <div className="bars-box">
      <ul className="bars">
        {bars.map(({ name, reviewed, aiOnly, total, open }) => (
          <li key={name}>
            <span>{open ? <Button {...open} kind="text" shown={name} /> : name}</span>
            <span className="track" aria-hidden="true">
              <i style={part(reviewed, total)} />
              <i style={part(aiOnly, total)} />
            </span>
            <span className="v">{say('bars.of', { reviewed, aiOnly, total })}</span>
          </li>
        ))}
      </ul>
      <p className="key">
        <span>
          <i className="key-reviewed" />
          {say('bars.reviewed')}
        </span>
        <span>
          <i className="key-ai" />
          {say('bars.aiOnly')}
        </span>
      </p>
    </div>
  );
}

/** Says that the camera is on, for as long as it is. */
export function CameraLight() {
  return (
    <span className="cam" role="status">
      <i />
      {useWords()('camera.on')}
    </span>
  );
}
