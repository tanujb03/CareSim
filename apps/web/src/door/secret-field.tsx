'use client';
import { type ControlName, control } from '@caresim/copilot';
import { PinField, TextField } from '@caresim/ui';

type SecretFieldProps = {
  name: ControlName;
  /** A password for staff, a PIN for trainees. */
  password: boolean;
  label: string;
  spoken?: string;
  help?: string | undefined;
  wrong?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  isNew?: boolean;
  /** Other people use this phone, so it may not offer to remember it. */
  forget: boolean;
};

export function SecretField({ name, password, spoken, isNew = false, forget, ...field }: SecretFieldProps) {
  if (!password)
    return (
      <PinField {...field} {...(spoken ? { spoken } : {})} control={control(name)} isNew={isNew} forget={forget} />
    );
  const autoComplete = forget ? 'off' : isNew ? 'new-password' : 'current-password';
  return <TextField {...field} control={control(name)} type="password" autoComplete={autoComplete} />;
}
