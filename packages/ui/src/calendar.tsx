'use client';
import { Popover } from 'radix-ui';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from './button.tsx';
import { type Control, useControl } from './controls.tsx';
import { addDays, addMonths, format, longDay, weekday, weeksOf } from './dates.ts';
import { FieldShell } from './field.tsx';
import { ChevronLeftIcon, ChevronRightIcon } from './icons.ts';
import { insideMain } from './place.ts';
import { useWords } from './words.tsx';

export interface CalendarProps {
  control: Control;
  /** The chosen day, as 2026-12-25. */
  value: string | undefined;
  onChange: (day: string) => void;
  /** Days before this one have passed. */
  earliest: string;
  /** The page's language, for the names of days and months. */
  locale: string;
}

/** A month of days. Arrows move by day and week, Page Up and Page Down by month, Home and End inside a week. */
export function Calendar({ control, value, onChange, earliest, locale }: CalendarProps) {
  const say = useWords();
  const [at, setAt] = useState(value ?? earliest);
  const grid = useRef<HTMLTableElement>(null);
  const byKey = useRef(false);
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus();
  }, [at]);

  const onKeyDown = (e: KeyboardEvent) => {
    const to: Record<string, () => string> = {
      ArrowLeft: () => addDays(at, -1),
      ArrowRight: () => addDays(at, 1),
      ArrowUp: () => addDays(at, -7),
      ArrowDown: () => addDays(at, 7),
      Home: () => addDays(at, -weekday(at)),
      End: () => addDays(at, 6 - weekday(at)),
      PageUp: () => addMonths(at, -1),
      PageDown: () => addMonths(at, 1),
    };
    const next = to[e.key]?.();
    if (!next) return;
    e.preventDefault();
    byKey.current = true;
    setAt(next);
  };
  const weeks = weeksOf(at);
  const month = format(at, locale, { month: 'long', year: 'numeric' });
  // 5 January 2026 was a Monday.
  const names = Array.from({ length: 7 }, (_, i) => addDays('2026-01-05', i));
  const turn = (id: string) => ({ id: `${control.id}.${id}`, risk: 'safe' as const, describe: control.describe });
  return (
    <div className="cal work">
      <div className="cal-head">
        <b aria-live="polite">{month}</b>
        <Button
          control={turn('earlier')}
          kind="paper"
          icon={ChevronLeftIcon}
          iconOnly
          label={say('calendar.earlier')}
          onClick={() => setAt(addMonths(at, -1))}
        />
        <Button
          control={turn('later')}
          kind="paper"
          icon={ChevronRightIcon}
          iconOnly
          label={say('calendar.later')}
          onClick={() => setAt(addMonths(at, 1))}
        />
      </div>
      <table ref={grid} role="grid" aria-label={month} onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {names.map((day) => (
              <th key={day} scope="col" abbr={format(day, locale, { weekday: 'long' })}>
                {format(day, locale, { weekday: 'narrow' })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((day, i) =>
                day ? (
                  <Day
                    key={day}
                    control={{ ...control, id: `${control.id}.${day}` }}
                    day={day}
                    name={longDay(day, locale)}
                    number={format(day, locale, { day: 'numeric' })}
                    chosen={day === value}
                    reachable={day === at}
                    passed={day < earliest}
                    onChoose={() => {
                      setAt(day);
                      onChange(day);
                    }}
                  />
                ) : (
                  <td key={i} />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface DayProps {
  control: Control;
  day: string;
  name: string;
  /** In the digits of the language. */
  number: string;
  chosen: boolean;
  reachable: boolean;
  passed: boolean;
  onChoose: () => void;
}

function Day({ control, day, name, number, chosen, reachable, passed, onChoose }: DayProps) {
  const why = useWords()('calendar.passed');
  const registered = useControl(control, { label: name, kind: 'date', disabledWhy: passed ? why : undefined });
  return (
    <td role="gridcell" aria-selected={chosen}>
      {/* Not "disabled": a person moving by keyboard must be able to pass over it and hear why. */}
      <button
        {...registered}
        type="button"
        data-day={day}
        tabIndex={reachable ? 0 : -1}
        aria-label={passed ? `${name}. ${why}` : name}
        aria-disabled={passed}
        onClick={() => !passed && onChoose()}
      >
        {number}
      </button>
    </td>
  );
}

export interface DatePickerProps extends CalendarProps {
  label: string;
  help?: string;
  wrong?: string | undefined;
  /** Shown instead of the date, such as "Today". */
  shown?: string | undefined;
}

/** A field that shows the day in words, and opens the calendar. */
export function DatePicker({ label, help, wrong, shown, ...calendar }: DatePickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const day = shown ?? (calendar.value ? longDay(calendar.value, calendar.locale) : '');
  const registered = useControl(calendar.control, { label, kind: 'date', value: calendar.value });
  return (
    <FieldShell id={id} label={label} help={help} wrong={wrong}>
      {(describedBy) => (
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            {...registered}
            id={id}
            className="field-button"
            aria-label={`${label}. ${day}`}
            aria-describedby={describedBy}
          >
            {day}
          </Popover.Trigger>
          <Popover.Portal container={insideMain()}>
            <Popover.Content
              className="cal-popover"
              aria-label={label}
              align="start"
              sideOffset={4}
              collisionPadding={8}
              onOpenAutoFocus={(e) => {
                // Straight to the chosen day, not to the arrows for the month.
                e.preventDefault();
                if (e.currentTarget instanceof HTMLElement)
                  e.currentTarget.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus();
              }}
            >
              <Calendar
                {...calendar}
                control={{ ...calendar.control, id: `${calendar.control.id}.calendar` }}
                onChange={(next) => {
                  calendar.onChange(next);
                  setOpen(false);
                }}
              />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </FieldShell>
  );
}
