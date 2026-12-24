'use client';
import type { ReactNode } from 'react';
import { Button, type ButtonProps } from './button.tsx';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';
import { TriangleAlertIcon } from './icons.ts';
import { useWords } from './words.tsx';

export interface StageNodeProps {
  control: Control;
  title: string;
  /** What happens here. For a faulted stage: what is wrong with it. */
  note: string;
  selected?: boolean;
  /** The checker found a fault here. The note must say which. */
  wrong?: boolean;
  /** An ending has a thick lower edge. */
  ending?: boolean;
  onSelect: () => void;
}

/** One moment in a scenario, on the studio's map. */
export function StageNode({ control, title, note, selected = false, wrong, ending, onSelect }: StageNodeProps) {
  const registered = useControl(control, { label: title, kind: 'list item' });
  return (
    <button
      {...registered}
      type="button"
      className={classes('stage', selected && 'is-on', wrong && 'is-wrong', ending && 'stage--end')}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <b>{title}</b>
      <span>{note}</span>
    </button>
  );
}

export interface MapLine {
  id: string;
  /** The path of the line, in the map's own units. */
  d: string;
  selected?: boolean;
  /** Shown only while the line is selected. */
  label?: { words: string; left: string; top: string };
}

/** The frame of the scenario map: the lines, and on top of them the stages. */
export function MapFrame({ label, lines, children }: { label: string; lines: MapLine[]; children: ReactNode }) {
  return (
    <section className="map" aria-label={label}>
      <svg className="edges" aria-hidden="true">
        {lines.map((line) => (
          <path key={line.id} d={line.d} className={line.selected ? 'is-on' : undefined} />
        ))}
      </svg>
      {children}
      {lines.map(
        ({ id, selected, label: at }) =>
          selected &&
          at && (
            <span key={id} className="map-label" style={{ left: at.left, top: at.top }}>
              {at.words}
            </span>
          ),
      )}
    </section>
  );
}

export interface FindingProps {
  /** The problem in plain words. */
  title: string;
  children: string;
  /** A warning does not block publishing. */
  warning?: boolean;
  /** The shortest way to make it happen. */
  steps?: string[];
  /** Shown only in the details, such as CHK-17. */
  code: string;
  control: Control;
  action?: ButtonProps;
}

/** Something the checker found. */
export function Finding({ title, children, warning = false, steps, code, control, action }: FindingProps) {
  const say = useWords();
  const details = say('finding.details');
  const registered = useControl(control, { label: details, kind: 'button' });
  return (
    <div className={warning ? 'finding finding--warn' : 'finding'}>
      <TriangleAlertIcon />
      <div>
        <h4>
          <span className="vh">{say(warning ? 'finding.warning' : 'finding.error')} </span>
          {title}
        </h4>
        <p>{children}</p>
        {steps && (
          <ol className="path">
            {steps.map((step, i) => (
              <li key={i}>
                {i > 0 && <span className="soft">{say('finding.next')} </span>}
                {step}
              </li>
            ))}
          </ol>
        )}
        <details>
          <summary {...registered}>{details}</summary>
          {code}
        </details>
      </div>
      {action && <Button kind="paper" {...action} />}
    </div>
  );
}
