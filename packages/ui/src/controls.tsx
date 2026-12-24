'use client';
import { createContext, type ReactNode, useContext, useEffect } from 'react';

// Design section 14.2. The real list is in packages/copilot. The app hands it in through ControlListProvider.
export type ControlKind = 'button' | 'link' | 'text' | 'choice' | 'date' | 'switch' | 'list item';
export type ControlRisk = 'safe' | 'change' | 'critical';

/** What a page must say about every control it places. The component adds the rest. */
export interface Control {
  id: string;
  risk: ControlRisk;
  /** What it does, in one sentence. */
  describe: string;
}

export interface ControlEntry extends Control {
  label: string;
  kind: ControlKind;
  value?: string | undefined;
  /** Why it cannot be used now. Left out when it can. */
  disabledWhy?: string | undefined;
}

export interface ControlList {
  /** Called when a control appears or changes. Gives back what to do when it goes away. */
  register(entry: ControlEntry): () => void;
}

const List = createContext<ControlList | null>(null);

export function ControlListProvider({ list, children }: { list: ControlList; children: ReactNode }) {
  return <List value={list}>{children}</List>;
}

/** What a registered control carries on the page. Without a list there is nothing, so whoever sees it can trust it. */
export type ControlMarks = { 'data-control'?: string; 'data-risk'?: ControlRisk };

/** Registers a control, and gives the marks by which the Copilot finds it on the page. */
export function useControl(
  { id, risk, describe }: Control,
  { label, kind, value, disabledWhy }: Omit<ControlEntry, keyof Control>,
): ControlMarks {
  const list = useContext(List);
  useEffect(
    () => list?.register({ id, risk, describe, label, kind, value, disabledWhy }),
    [list, id, risk, describe, label, kind, value, disabledWhy],
  );
  return list ? { 'data-control': id, 'data-risk': risk } : {};
}
