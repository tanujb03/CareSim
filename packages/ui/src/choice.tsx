'use client';
import { useId } from 'react';
import { type Control, useControl } from './controls.tsx';
import { type Option, optionName, SelectField } from './field.tsx';

const SHOWN_OPENLY = 5;

export interface PickOneProps {
  control: Control;
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}

/** Up to five choices stand openly. More than that is a select. */
export function PickOne(props: PickOneProps) {
  return props.options.length > SHOWN_OPENLY ? <SelectField {...props} /> : <Radios {...props} />;
}

function Radios({ control, label, options, value, onChange }: PickOneProps) {
  const name = useId();
  const registered = useControl(control, { label, kind: 'choice', value: optionName(options, value) });
  return (
    <fieldset {...registered} className="field">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="choice">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={Boolean(o.disabledWhy)}
            onChange={() => onChange(o.value)}
          />
          <Words label={o.label} note={o.disabledWhy ?? o.note} />
        </label>
      ))}
    </fieldset>
  );
}

export interface OnOffProps {
  control: Control;
  label: string;
  note?: string | undefined;
  on: boolean;
  onChange: (on: boolean) => void;
  /** It must be ticked and is not. Say so in words nearby. */
  wrong?: boolean;
  disabledWhy?: string | undefined;
}

/** One of several to tick, saved with the rest of the form. */
export function Checkbox(props: OnOffProps) {
  return <OnOff {...props} kind="choice" />;
}

/** Takes effect at once. If the person must also press Save, use a Checkbox. */
export function Switch(props: OnOffProps) {
  return <OnOff {...props} kind="switch" />;
}

function OnOff({
  control,
  label,
  note,
  on,
  onChange,
  wrong,
  disabledWhy,
  kind,
}: OnOffProps & { kind: 'choice' | 'switch' }) {
  const registered = useControl(control, { label, kind, value: on ? 'on' : 'off', disabledWhy });
  return (
    <label className={kind === 'switch' ? 'choice switch' : 'choice'}>
      <input
        {...registered}
        type="checkbox"
        role={kind === 'switch' ? 'switch' : undefined}
        checked={on}
        aria-invalid={wrong || undefined}
        disabled={Boolean(disabledWhy)}
        onChange={(e) => onChange(e.target.checked)}
      />
      <Words label={label} note={disabledWhy ?? note} />
    </label>
  );
}

function Words({ label, note }: { label: string; note?: string | undefined }) {
  return (
    <span>
      {label}
      {note && <span className="note">{note}</span>}
    </span>
  );
}
