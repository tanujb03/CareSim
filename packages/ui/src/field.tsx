'use client';
import { type ChangeEvent, type ReactNode, useId, useState } from 'react';
import { classes } from './classes.ts';
import { type Control, type ControlKind, useControl } from './controls.tsx';
import { TriangleAlertIcon } from './icons.ts';
import { useWords } from './words.tsx';

interface FieldFrame {
  /** The name above the field, always visible. */
  label: string;
  help?: string | undefined;
  /** What is wrong and what to do. From the server, or from the page. */
  wrong?: string | undefined;
}

/** Name above, help and error below. Used by every field here, and by the date picker. */
export function FieldShell({
  id,
  label,
  help,
  wrong,
  children,
}: FieldFrame & { id: string; children: (describedBy: string | undefined) => ReactNode }) {
  const describedBy = classes(wrong && `${id}-wrong`, help && `${id}-help`) || undefined;
  return (
    <div className={classes('field', wrong && 'is-wrong')}>
      <label htmlFor={id}>{label}</label>
      {children(describedBy)}
      {wrong && (
        <span className="wrong" id={`${id}-wrong`} role="alert">
          <TriangleAlertIcon />
          {wrong}
        </span>
      )}
      {help && (
        <span className="help" id={`${id}-help`}>
          {help}
        </span>
      )}
    </div>
  );
}

interface FieldProps extends FieldFrame {
  control: Control;
  value: string;
  onChange: (value: string) => void;
  /** Looks at the value when the person leaves the field, never while they type. */
  check?: (value: string) => string | undefined;
  disabledWhy?: string | undefined;
}

/** "shown": what the control list says instead of the value. */
function useField(props: FieldProps, kind: ControlKind, shown: string | undefined) {
  const { control, label, value, onChange, check, wrong, disabledWhy } = props;
  const id = useId();
  const [found, setFound] = useState<string>();
  const registered = useControl(control, { label, kind, value: shown, disabledWhy });
  const problem = wrong ?? found;
  return {
    id,
    problem,
    input: {
      ...registered,
      id,
      value,
      disabled: Boolean(disabledWhy),
      'aria-invalid': problem ? true : undefined,
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        // Once the mistake is put right the message goes at once. A new one waits until the field is left.
        if (found) setFound(check?.(e.target.value));
        onChange(e.target.value);
      },
      onBlur: () => setFound(check?.(value)),
    },
  };
}

export interface TextFieldProps extends FieldProps {
  type?: 'text' | 'email' | 'tel' | 'password';
  /** An example, never the name. */
  placeholder?: string;
  autoComplete?: string;
  lang?: string;
  /** More than one line. */
  rows?: number;
  /** Only digits, and no more than these: a phone shows its number keyboard. */
  digits?: number;
}

export function TextField(props: TextFieldProps) {
  const { label, help, type = 'text', placeholder, autoComplete, lang, rows, digits } = props;
  // The control list, and with it the Copilot, never gets a secret.
  // Not with "maxLength": it would cut a number that is pasted with a space in it.
  const onChange = (typed: string) =>
    props.onChange(digits === undefined ? typed : typed.replaceAll(/\D/g, '').slice(0, digits));
  const { id, problem, input } = useField(
    { ...props, onChange },
    'text',
    type === 'password' ? undefined : props.value,
  );
  const extra = { ...input, placeholder, autoComplete, lang };

  return (
    <FieldShell id={id} label={label} help={help} wrong={problem}>
      {(describedBy) =>
        rows ? (
          <textarea {...extra} rows={rows} aria-describedby={describedBy} />
        ) : (
          <input
            {...extra}
            type={type}
            inputMode={digits === undefined ? undefined : 'numeric'}
            aria-describedby={describedBy}
          />
        )
      }
    </FieldShell>
  );
}

export interface Option {
  value: string;
  label: string;
  /** A second, softer line. */
  note?: string;
  /** Listed, but cannot be chosen, and why. */
  disabledWhy?: string | undefined;
}

/** What the chosen option says. */
export const optionName = (options: readonly Option[], value: string): string =>
  options.find((one) => one.value === value)?.label ?? '';

export interface SelectFieldProps extends FieldProps {
  options: Option[];
}

export function SelectField(props: SelectFieldProps) {
  const { label, help, options } = props;
  // The words of the choice, as the person sees it. Its value is often an ID.
  const { id, problem, input } = useField(props, 'choice', optionName(options, props.value));
  return (
    <FieldShell id={id} label={label} help={help} wrong={problem}>
      {(describedBy) => (
        <select {...input} aria-describedby={describedBy}>
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={Boolean(o.disabledWhy)}>
              {o.disabledWhy ? `${o.label}. ${o.disabledWhy}` : o.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}

export interface PinFieldProps extends Omit<FieldProps, 'check' | 'disabledWhy'> {
  /** What a screen reader hears before "6 digits". Without it, the label. */
  spoken?: string;
  /** A new PIN is being chosen, so the phone may offer to remember it. */
  isNew?: boolean;
  /** Other people use this phone, so it may not offer to remember it. */
  forget?: boolean;
}

const DIGITS = [0, 1, 2, 3, 4, 5];

/** Six boxes to look at, one field to type in. So pasting works, and a screen reader hears "PIN, 6 digits". */
export function PinField({
  control,
  label,
  spoken = label,
  help,
  wrong,
  value,
  onChange,
  isNew = false,
  forget = false,
}: PinFieldProps) {
  const id = useId();
  const say = useWords();
  // The value is a secret, so the control list never gets it.
  const registered = useControl(control, { label, kind: 'text' });
  return (
    <FieldShell id={id} label={label} help={help} wrong={wrong}>
      {(describedBy) => (
        <div className="pin">
          <input
            {...registered}
            id={id}
            type="password"
            inputMode="numeric"
            autoComplete={forget ? 'off' : isNew ? 'new-password' : 'current-password'}
            aria-label={say('pin.name', { label: spoken })}
            aria-describedby={describedBy}
            aria-invalid={wrong ? true : undefined}
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, DIGITS.length))}
          />
          {DIGITS.map((i) => (
            <span
              key={i}
              aria-hidden="true"
              className={classes('pin-box', i === Math.min(value.length, DIGITS.length - 1) && 'is-next')}
            >
              {i < value.length && '•'}
            </span>
          ))}
        </div>
      )}
    </FieldShell>
  );
}
