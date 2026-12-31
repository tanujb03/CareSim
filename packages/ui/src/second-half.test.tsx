// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import {
  Bars,
  BottomNavigation,
  Button,
  Calendar,
  CameraLight,
  CopilotBar,
  CopilotPanel,
  CopilotPerch,
  CopilotSparrow,
  DatePicker,
  DebriefPoint,
  Door,
  Empty,
  Finding,
  type Flower,
  Garland,
  InboxIcon,
  MapFrame,
  Menu,
  NoBetterPath,
  PathNotTaken,
  Search,
  Sheet,
  SideNavigation,
  StageNode,
  Table,
  Tabs,
} from './index.ts';
import { control, Keep, reducedMotion, show } from './testing.tsx';

const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent;

describe('Garland', () => {
  const flowers: Flower[] = ['half', 'droop', 'bloom', 'knot'];

  test('each flower is a button with its turn and what happened, and the open one says so', async () => {
    const onOpen = vi.fn();
    const { controls, container } = show(
      <Garland flowers={flowers} label="Your conversation" open={2} press={{ control: control('turn'), onOpen }} />,
    );
    const list = screen.getByRole('list', { name: 'Your conversation' });
    const names = within(list)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['garland.half 1', 'garland.droop 2', 'garland.bloom 3', 'garland.knot 4']);
    expect(screen.getByRole('button', { expanded: true }).getAttribute('aria-label')).toBe('garland.droop 2');
    expect([...controls.keys()]).toEqual(['turn.1', 'turn.2', 'turn.3', 'turn.4']);
    // Four shapes, not four colours.
    expect(new Set([...container.querySelectorAll('.flower')].map((f) => f.className)).size).toBe(4);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledWith(1);
    // The arrow keys go along it, and stop at its ends.
    await userEvent.keyboard('{ArrowLeft}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(focused()).toBe('garland.knot 4');
    await userEvent.keyboard('{ArrowLeft}{Enter}');
    expect(onOpen).toHaveBeenLastCalledWith(3);
  });

  test('the thread draws itself only when asked', () => {
    const garland = (drawing: boolean) => <Garland flowers={flowers} label="G" drawing={drawing} />;
    expect(show(garland(true)).container.querySelectorAll('.is-drawing')).toHaveLength(1);
    expect(show(garland(false)).container.querySelectorAll('.is-drawing')).toHaveLength(0);
  });

  test('the path not taken is pale and has its own name, and its flowers are only looked at', () => {
    show(
      <PathNotTaken
        yours={{ label: 'What happened', flowers: ['half', 'droop'], children: 'Trust fell.' }}
        better={{ label: 'What could have', flowers: ['half', 'bloom'], children: 'It would have risen.' }}
        turn={2}
      />,
    );
    const pale = screen.getByRole('list', { name: 'What could have' });
    expect(pale.closest('.garland--pale')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'What happened' }).closest('.garland--pale')).toBeNull();
    expect(within(pale).getByRole('img', { name: 'garland.bloom 2' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    show(<NoBetterPath />);
    expect(screen.getByText('path.none')).toBeTruthy();
  });
});

describe('Door', () => {
  const door = (onIn?: () => void) => (
    <Door
      control={control('visit')}
      title="Mr. Joshi doesn’t want a bath"
      note="Guided. Due Friday."
      goIn="Go in"
      href="/visits/1"
      {...(onIn && { onIn })}
    />
  );

  test('pressed, it opens for as long as the light takes, and then goes in', () => {
    vi.useFakeTimers();
    const onIn = vi.fn();
    const { container } = show(door(onIn));
    fireEvent.click(screen.getByRole('link', { name: /Go in/ }));
    expect(container.querySelector('.door-light')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1400));
    expect(onIn).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(onIn).toHaveBeenCalledOnce();
  });

  test('with reduced motion it goes in at once', () => {
    reducedMotion();
    const onIn = vi.fn();
    show(door(onIn));
    fireEvent.click(screen.getByRole('link', { name: /Go in/ }));
    expect(onIn).toHaveBeenCalledOnce();
  });

  test('shut, it cannot be pressed and says why', () => {
    show(<Door control={control('v')} title="The extra tablet" note="Opens after Mr. Joshi’s visit." />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Opens after Mr. Joshi’s visit.')).toBeTruthy();
  });
});

describe('DebriefPoint', () => {
  const point = (reviewed?: string) => (
    <DebriefPoint
      title="You gave an order"
      said={{ words: 'Uthiye.', lang: 'hi-Latn' }}
      better={{ words: 'Kya hum chalein?', lang: 'hi-Latn', isLine: true }}
      why="His hands closed on the towel."
      again={{ control: control('again'), onPress: () => {} }}
      disagree={{ control: control('disagree'), onPress: () => {} }}
      {...(reviewed && { reviewed })}
    />
  );

  test('keeps the order of the README, and says when nobody has reviewed it', () => {
    show(point());
    const text = screen.getByRole('article').textContent ?? '';
    const parts = ['You gave an order', 'Uthiye.', 'Kya hum chalein?', 'His hands', 'debrief.notReviewed'];
    const places = [...parts, 'debrief.again', 'debrief.disagree'].map((p) => text.indexOf(p));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(screen.getByText('Uthiye.').lang).toBe('hi-Latn');
  });

  test('after a review it says who, and "I disagree" stays', () => {
    show(point('Reviewed by Kavita'));
    expect(screen.getByText('Reviewed by Kavita')).toBeTruthy();
    expect(screen.queryByText('debrief.notReviewed')).toBeNull();
    expect(screen.getByRole('button', { name: 'debrief.disagree' })).toBeTruthy();
  });
});

describe('Studio', () => {
  test('a stage is pressed by keyboard and shows what it is', async () => {
    const onSelect = vi.fn();
    show(
      <MapFrame
        label="Map of the scenario"
        lines={[
          { id: 'a', d: 'M0 0 L1 1', label: { words: 'not selected', left: '0%', top: '0%' } },
          { id: 'b', d: 'M1 1 L2 2', selected: true, label: { words: 'asks permission', left: '50%', top: '50%' } },
        ]}
      >
        <StageNode control={control('s1')} title="Listening" note="Unlocks: fear" selected onSelect={onSelect} />
        <StageNode control={control('s2')} title="Angry" note="Nothing leads out" wrong ending onSelect={onSelect} />
      </MapFrame>,
    );
    const map = screen.getByRole('region', { name: 'Map of the scenario' });
    expect(map.querySelectorAll('path')).toHaveLength(2);
    expect(within(map).getByText('asks permission')).toBeTruthy();
    expect(within(map).queryByText('not selected')).toBeNull();
    expect(screen.getByRole('button', { pressed: true }).className).toBe('stage is-on');
    const angry = screen.getByRole('button', { name: /Angry/ });
    expect(angry.className).toBe('stage is-wrong stage--end');
    expect(angry.textContent).toContain('Nothing leads out');
    angry.focus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledOnce();
  });

  test('a finding shows its problem and steps, says error or warning, and keeps its code in the details', () => {
    show(
      <>
        <Finding
          title="One polite phrase wins"
          steps={['asks', 'asks again']}
          code="CHK-17"
          control={control('f1')}
          action={{ control: control('play'), label: 'Watch it happen' }}
        >
          Trust goes to 10.
        </Finding>
        <Finding title="This rule never runs" warning code="CHK-04" control={control('f2')}>
          It needs 11.
        </Finding>
      </>,
    );
    expect(screen.getByRole('heading', { name: 'finding.error One polite phrase wins' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'finding.warning This rule never runs' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['asks', 'finding.next asks again']);
    expect(screen.getByText('CHK-17').tagName).toBe('DETAILS');
    expect(screen.getByRole('button', { name: 'Watch it happen' })).toBeTruthy();
  });
});

describe('Table', () => {
  const rows = [
    { id: 'a', name: 'Asha', wait: 2 },
    { id: 'b', name: 'Imran', wait: 1 },
    { id: 'c', name: 'Sunita', wait: 5 },
  ];
  const table = (onOpen = vi.fn(), press = vi.fn()) => (
    <Table
      label="To review"
      rows={rows}
      rowId={(r) => r.id}
      rowName={(r) => r.name}
      control={control('row')}
      onOpen={onOpen}
      columns={[
        { id: 'name', title: 'Trainee', cell: (r) => r.name, phone: 'name' },
        { id: 'wait', title: 'Waiting', cell: (r) => r.wait, number: true, phone: 'time' },
        {
          id: 'more',
          title: 'More',
          cell: (r) => <Button control={control(`m${r.id}`)} label="More" onClick={press} />,
        },
      ]}
    />
  );
  const chosen = () => screen.getByRole('row', { selected: true }).querySelector('th')?.textContent;

  test('the first row is selected on arrival; arrows, Home and End move; Enter opens', async () => {
    const onOpen = vi.fn();
    const { controls } = show(table(onOpen));
    expect(chosen()).toBe('Asha');
    await userEvent.tab();
    await userEvent.keyboard('{ArrowDown}');
    expect(chosen()).toBe('Imran');
    expect(document.activeElement?.textContent).toContain('Imran');
    await userEvent.keyboard('{End}{ArrowDown}');
    expect(chosen()).toBe('Sunita');
    await userEvent.keyboard('{Enter}');
    expect(onOpen).toHaveBeenLastCalledWith(rows[2]);
    await userEvent.keyboard('{Home}{ArrowUp}');
    expect(chosen()).toBe('Asha');
    expect(controls.get('row.b')).toMatchObject({ label: 'Imran', kind: 'list item' });
  });

  test('the page can choose the row, hears which one is chosen, and can show something below it', async () => {
    const onChoose = vi.fn();
    show(
      <Table
        label="Activity"
        rows={rows}
        rowId={(r) => r.id}
        rowName={(r) => r.name}
        control={control('row')}
        onOpen={() => {}}
        chosen="b"
        onChoose={onChoose}
        below={(r) => r.id === 'b' && <p>Before and after</p>}
        columns={[
          { id: 'name', title: 'Who', cell: (r) => r.name },
          { id: 'more', title: 'More', quiet: true, cell: () => null },
        ]}
      />,
    );
    expect(chosen()).toBe('Imran');
    expect(screen.getByRole('row', { name: 'Imran' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('row', { name: 'Asha' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText('Before and after').closest('td')?.colSpan).toBe(2);
    expect(screen.getByRole('columnheader', { name: 'More' }).querySelector('.vh')).toBeTruthy();
    screen.getByRole('row', { name: 'Imran' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onChoose).toHaveBeenLastCalledWith(rows[2]);
  });

  test('no row is chosen when the page says so, and the Tab key still reaches the first', async () => {
    const columns = [{ id: 'name', title: 'Who', cell: (r: (typeof rows)[number]) => r.name }];
    const shared = { label: 'Batches', rows, columns, control: control('row'), onOpen: () => {}, chosen: null };
    show(<Table {...shared} rowId={(r) => r.id} rowName={(r) => r.name} />);
    expect(screen.queryByRole('row', { selected: true })).toBeNull();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('Asha');
  });

  test('a button in a row does its own work and does not open the row', async () => {
    const onOpen = vi.fn();
    const press = vi.fn();
    show(table(onOpen, press));
    const [more] = screen.getAllByRole('button', { name: 'More' });
    more?.focus();
    await userEvent.keyboard('{Enter}');
    expect([press.mock.calls.length, onOpen.mock.calls.length]).toEqual([1, 0]);
  });

  test('keeps its meaning when it is drawn as lines, and aligns numbers', () => {
    show(table());
    expect(screen.getByRole('grid', { name: 'To review' }).className).toContain('table--lines');
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
    expect(screen.getAllByRole('rowheader')).toHaveLength(3);
    expect(screen.getByRole('gridcell', { name: '5' }).className).toBe('num on-phone-time');
  });
});

describe('Navigation', () => {
  const place = (label: string, more = {}) => ({
    control: control(label),
    label,
    href: `/${label}`,
    icon: InboxIcon,
    ...more,
  });

  test('says which place is the current one, and counts only what waits', () => {
    show(
      <SideNavigation
        brand="CareSim"
        who="Kavita"
        places={[place('Review', { current: true, count: 12 }), place('Batches', { count: 0 })]}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'nav.main' })).toBeTruthy();
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Review12');
    expect(screen.getByRole('link', { name: 'Batches' }).textContent).toBe('Batches');
  });

  test('the lower bar holds the places and the perch', () => {
    show(
      <BottomNavigation
        places={[place('Visits', { current: true }), place('Me')]}
        perch={<CopilotPerch control={control('copilot')} at="bar" onOpen={() => {}} />}
      />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'copilot.openPanel' })).toBeTruthy();
  });

  test('tabs move with the arrow keys', async () => {
    const tabs = ['Waiting', 'Reviewed'].map((label) => ({ id: label, label, control: control(label) }));
    show(
      <Keep start="Waiting">
        {(value, set) => (
          <Tabs label="Which" tabs={tabs} value={value} onChange={set}>
            {`List of ${value}`}
          </Tabs>
        )}
      </Keep>,
    );
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Reviewed');
    expect(screen.getByRole('tabpanel').textContent).toBe('List of Reviewed');
  });
});

test('an empty page has one object, or none on a working screen', () => {
  const { container } = show(
    <>
      <Empty object="stool" title="Nobody to visit yet">
        A door will appear.
      </Empty>
      <Empty action={{ control: control('go'), label: 'Set a visit' }}>Set one.</Empty>
    </>,
  );
  expect(container.querySelectorAll('.clay')).toHaveLength(1);
  expect(screen.getAllByRole('heading')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Set a visit' })).toBeTruthy();
});

describe('Copilot', () => {
  const controls = {
    shrink: control('shrink'),
    close: control('close'),
    message: control('message'),
    talk: control('talk'),
  };

  test('lists its steps, marks the current one, and sends what is typed', async () => {
    const onSend = vi.fn();
    const onClose = vi.fn();
    show(
      <CopilotPanel
        controls={controls}
        asked="Give Batch 3 the bath visit"
        steps={[
          { state: 'done', text: 'Opened Assignments' },
          { state: 'now', text: 'Setting the date' },
          { state: 'later', text: 'Show you' },
          { state: 'stop', text: 'Press this yourself' },
        ]}
        listening="off"
        loudness={() => 0}
        onListening={() => {}}
        onSend={onSend}
        onShrink={() => {}}
        onClose={onClose}
      />,
    );
    const panel = screen.getByRole('region', { name: 'copilot.name' });
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((l) => l.className),
    ).toEqual(['done', 'now', 'later', 'stop']);
    expect(within(panel).getByRole('listitem', { current: 'step' }).textContent).toBe('Setting the date');
    const input = screen.getByRole('textbox', { name: 'copilot.message' });
    await userEvent.type(input, '  {Enter}');
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.type(input, 'due Friday{Enter}');
    expect(onSend).toHaveBeenCalledWith('due Friday');
    expect(input).toHaveProperty('value', '');
    await userEvent.click(screen.getByRole('button', { name: 'copilot.close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('shrunk, it shows the step and Stop', async () => {
    const onStop = vi.fn();
    show(
      <CopilotBar
        controls={{ stop: control('stop'), open: control('open') }}
        step="Finding who has not practised"
        onStop={onStop}
        onOpen={() => {}}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe('Finding who has not practised');
    await userEvent.click(screen.getByRole('button', { name: 'copilot.stop' }));
    expect(onStop).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'copilot.open' })).toBeTruthy();
  });

  test('asleep, it says why, in its name and in the panel', () => {
    const { container } = show(
      <CopilotPerch control={control('c')} at="side" asleepWhy="I’m away" onOpen={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'copilot.name. I’m away' })).toBeTruthy();
    expect(container.querySelector('.sparrow-sleep')).toBeTruthy();
    show(panel('off', 'I’m away'));
    expect(screen.getByText('I’m away')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  const panel = (listening: 'off' | 'held' | 'on', awayWhy?: string) => (
    <CopilotPanel
      controls={controls}
      steps={[]}
      awayWhy={awayWhy}
      listening={listening}
      loudness={() => 1}
      onListening={() => {}}
      onSend={() => {}}
      onShrink={() => {}}
      onClose={() => {}}
    />
  );

  test('listening shows a wave and words, not only a colour', () => {
    const { container } = show(panel('held'));
    expect(screen.getByText('talk.letGo')).toBeTruthy();
    expect(container.querySelector('.talk-wave')).toBeTruthy();
  });

  const pose = (box: HTMLElement) => box.querySelector('.sparrow')?.className;
  const flight = (act_: 'tap' | 'look', onDone: () => void) => (
    <Keep start={{ x: 10, y: 10 }}>
      {(at, set) => (
        <>
          <button type="button" onClick={() => set({ x: 300, y: 80 })}>
            next
          </button>
          <button type="button" onClick={() => set({ x: 20, y: 80 })}>
            back
          </button>
          <CopilotSparrow at={at} act={act_} onDone={onDone} />
        </>
      )}
    </Keep>
  );

  test('the sparrow flies, lands, waits, and only then taps', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { container } = show(flight('tap', onDone));
    act(() => vi.advanceTimersByTime(2000));
    onDone.mockClear();
    fireEvent.click(screen.getByText('next'));
    expect(pose(container)).toBe('sparrow sparrow--fly sparrow--right');
    act(() => vi.advanceTimersByTime(610));
    expect(pose(container)).toBe('sparrow sparrow--land');
    act(() => vi.advanceTimersByTime(200));
    expect(pose(container)).toBe('sparrow sparrow--tap');
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(600));
    expect(onDone).toHaveBeenCalledOnce();
  });

  test('it is turned round only while it flies to the right', () => {
    vi.useFakeTimers();
    const { container } = show(flight('tap', () => {}));
    fireEvent.click(screen.getByText('next'));
    expect(pose(container)).toContain('sparrow--right');
    act(() => vi.advanceTimersByTime(610));
    expect(pose(container)).toBe('sparrow sparrow--land');
    fireEvent.click(screen.getByText('back'));
    expect(pose(container)).toBe('sparrow sparrow--fly');
  });

  test('at a button for a person it only looks, and with reduced motion it never flies', () => {
    reducedMotion();
    vi.useFakeTimers();
    const { container } = show(flight('look', () => {}));
    fireEvent.click(screen.getByText('next'));
    expect(pose(container)).toBe('sparrow sparrow--land');
    act(() => vi.advanceTimersByTime(300));
    expect(pose(container)).toBe('sparrow sparrow--look');
  });
});

describe('Date picker', () => {
  const calendar = (onChange = vi.fn()) => (
    <Keep start="2026-12-25">
      {(value, set) => (
        <Calendar
          control={control('due', 'change')}
          value={value}
          earliest="2026-12-23"
          locale="en-IN"
          onChange={(day) => {
            set(day);
            onChange(day);
          }}
        />
      )}
    </Keep>
  );

  test('the whole of it works by keyboard', async () => {
    const onChange = vi.fn();
    show(calendar(onChange));
    screen.getByRole('button', { name: 'Friday 25 December' }).focus();
    const steps: [string, string][] = [
      ['{ArrowRight}', 'Saturday 26 December'],
      ['{ArrowDown}', 'Saturday 2 January'],
      ['{ArrowUp}', 'Saturday 26 December'],
      ['{Home}', 'Monday 21 December. calendar.passed'],
      ['{End}', 'Sunday 27 December'],
      ['{PageDown}', 'Wednesday 27 January'],
      ['{PageUp}', 'Sunday 27 December'],
      ['{ArrowLeft}', 'Saturday 26 December'],
    ];
    for (const [key, name] of steps) {
      await userEvent.keyboard(key);
      expect(focused()).toBe(name);
    }
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('2026-12-26');
    expect(screen.getByRole('gridcell', { selected: true }).textContent).toBe('26');
  });

  test('in Marathi the days, the month and the field use the same digits', () => {
    show(<Calendar control={control('d')} value="2026-12-25" earliest="2026-12-23" locale="mr" onChange={() => {}} />);
    expect(screen.getByRole('gridcell', { selected: true }).textContent).toBe('२५');
    expect(screen.getByRole('grid').getAttribute('aria-label')).toBe('डिसेंबर २०२६');
  });

  test('a day that has passed says so and cannot be chosen', async () => {
    const onChange = vi.fn();
    const { controls } = show(calendar(onChange));
    await userEvent.click(screen.getByRole('button', { name: 'Tuesday 22 December. calendar.passed' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(controls.get('due.2026-12-22')?.disabledWhy).toBe('calendar.passed');
    expect(controls.get('due.2026-12-23')?.disabledWhy).toBeUndefined();
  });

  test('the field opens on the chosen day, and Esc or choosing closes it', async () => {
    show(
      <Keep start="2026-12-25">
        {(value, set) => (
          <DatePicker
            label="Due"
            control={control('due')}
            value={value}
            onChange={set}
            earliest="2026-12-23"
            locale="en-IN"
          />
        )}
      </Keep>,
    );
    const field = screen.getByRole('button', { name: 'Due. Friday 25 December' });
    field.focus();
    await userEvent.keyboard('{Enter}');
    expect(focused()).toBe('Friday 25 December');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('grid')).toBeNull());
    expect(document.activeElement).toBe(field);
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowRight}{Enter}');
    await waitFor(() => expect(screen.queryByRole('grid')).toBeNull());
    expect(field.textContent).toBe('Saturday 26 December');
  });
});

describe('Page pieces', () => {
  test('a sheet has a name, and Esc closes it', async () => {
    const onClose = vi.fn();
    show(
      <Sheet open onClose={onClose} title="Take your time">
        <p>Nothing is lost.</p>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Take your time' })).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('a menu opens, moves and chooses by keyboard', async () => {
    const choose = vi.fn();
    const { controls } = show(
      <Menu
        label="For Kavita"
        items={[
          { control: control('code'), label: 'New sign-in code', onChoose: () => {} },
          { control: control('remove', 'critical'), label: 'Remove', onChoose: choose, final: true },
        ]}
      >
        <Button control={control('more')} label="More for Kavita" />
      </Menu>,
    );
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    expect(controls.get('remove')?.risk).toBe('critical');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(choose).toHaveBeenCalledOnce();
  });

  test('search has a name that is not its example', async () => {
    show(
      <Keep start="">
        {(v, set) => (
          <Search control={control('s')} label="Search people" placeholder="Name or ID" value={v} onChange={set} />
        )}
      </Keep>,
    );
    const box = screen.getByRole('searchbox', { name: 'Search people' });
    await userEvent.type(box, 'Asha');
    expect(box).toHaveProperty('value', 'Asha');
  });

  test('bars say reviewed and AI-only apart, and the camera light is a status', () => {
    show(
      <>
        <Bars bars={[{ name: 'Asks first', reviewed: 11, aiOnly: 3, total: 25 }]} />
        <CameraLight />
      </>,
    );
    expect(screen.getByText('bars.spoken 11 3 25')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('camera.on');
  });
});
