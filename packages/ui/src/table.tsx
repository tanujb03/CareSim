'use client';
import { Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { classes } from './classes.ts';
import { type Control, useControl } from './controls.tsx';

export interface Column<Row> {
  id: string;
  title: string;
  /** The title is only spoken: for a column of buttons. */
  quiet?: boolean;
  cell: (row: Row) => ReactNode;
  /** Aligned right, with digits of equal width. */
  number?: boolean;
  /**
   * Where it goes when a row becomes two lines on a phone: name and reason, then visit and time.
   * "act" is for a button, beside both lines. A table without places scrolls sideways in its own box instead.
   */
  phone?: 'name' | 'reason' | 'visit' | 'time' | 'act';
}

export interface TableProps<Row> {
  label: string;
  columns: Column<Row>[];
  rows: Row[];
  rowId: (row: Row) => string;
  /** The name of a row, for the control list. */
  rowName: (row: Row) => string;
  /** For the rows together: each adds its own ID. */
  control: Control;
  onOpen: (row: Row) => void;
  /** The chosen row, if the page needs to know it. Without it, or once it has gone, the first one. Null: none. */
  chosen?: string | null | undefined;
  onChoose?: (row: Row) => void;
  /** What an open row shows below itself. Nothing: it is closed. A table that never opens a row leaves this out. */
  below?: (row: Row) => ReactNode;
}

/** Trainer and centre lists. Arrow keys move, Enter opens, and the first row is selected on arrival. */
export function Table<Row>(props: TableProps<Row>) {
  const { label, columns, rows, rowId, rowName, control, onOpen, onChoose, below } = props;
  const [own, setOwn] = useState<string>();
  const chosen = props.chosen === undefined ? own : props.chosen;
  const choose = (row: Row) => {
    setOwn(rowId(row));
    onChoose?.(row);
  };
  const body = useRef<HTMLTableSectionElement>(null);
  const moved = useRef(false);
  // Nobody chosen yet, or the chosen row has gone: the first one.
  const at = Math.max(
    0,
    rows.findIndex((r) => rowId(r) === chosen),
  );

  const move = (to: number) => {
    const row = rows[Math.min(rows.length - 1, Math.max(0, to))];
    if (!row) return;
    moved.current = true;
    choose(row);
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    body.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  });
  const keys: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 };
  const onKeyDown = (e: KeyboardEvent) => {
    // A button inside a row keeps its own keys.
    if (!(e.target instanceof HTMLTableRowElement)) return;
    const to = keys[e.key];
    const row = rows[at];
    if (to !== undefined) move(to);
    else if (e.key === 'Enter' && row) onOpen(row);
    else return;
    e.preventDefault();
  };
  const lines = columns.some((c) => c.phone);
  return (
    <div className="scroll">
      {/* The roles are written out, because a table drawn as lines on a phone loses its own. Only the rows of a treegrid open. */}
      <table className={lines ? 'table table--lines' : 'table'} role={below ? 'treegrid' : 'grid'} aria-label={label}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((c) => (
              <th key={c.id} role="columnheader" scope="col" className={c.number ? 'num' : undefined}>
                {c.quiet ? <span className="vh">{c.title}</span> : c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body} role="rowgroup" onKeyDown={onKeyDown}>
          {rows.map((row, i) => {
            const more = below?.(row);
            return (
              <Fragment key={rowId(row)}>
                <TableRow
                  row={row}
                  columns={columns}
                  control={{ ...control, id: `${control.id}.${rowId(row)}` }}
                  name={rowName(row)}
                  selected={i === at && chosen !== null}
                  reachable={i === at}
                  expanded={below && Boolean(more)}
                  onSelect={() => choose(row)}
                  onOpen={() => onOpen(row)}
                />
                {more && (
                  <tr role="row" className="table-below">
                    <td role="gridcell" colSpan={columns.length}>
                      {more}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface TableRowProps<Row> {
  row: Row;
  columns: Column<Row>[];
  control: Control;
  name: string;
  selected: boolean;
  /** The one that the Tab key reaches. */
  reachable: boolean;
  expanded: boolean | undefined;
  onSelect: () => void;
  onOpen: () => void;
}

function TableRow<Row>(props: TableRowProps<Row>) {
  const { row, columns, control, name, selected, reachable, expanded, onSelect, onOpen } = props;
  const registered = useControl(control, { label: name, kind: 'list item' });
  return (
    <tr
      {...registered}
      role="row"
      className={selected ? 'is-on' : undefined}
      aria-selected={selected}
      aria-expanded={expanded}
      tabIndex={reachable ? 0 : -1}
      onFocus={(e) => e.target === e.currentTarget && onSelect()}
      onClick={(e) => {
        // A button inside the row does its own work, and so does its menu, which stands somewhere else on the page.
        if (!(e.target instanceof Element) || !e.currentTarget.contains(e.target)) return;
        if (e.target.closest('a, button')) return;
        onOpen();
      }}
    >
      {columns.map((c, i) => {
        const className = classes(c.number && 'num', c.phone && `on-phone-${c.phone}`) || undefined;
        return i === 0 ? (
          <th key={c.id} role="rowheader" scope="row" className={className}>
            {c.cell(row)}
          </th>
        ) : (
          <td key={c.id} role="gridcell" className={className}>
            {c.cell(row)}
          </td>
        );
      })}
    </tr>
  );
}
