// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import {
  BodyCue,
  Button,
  type ButtonKind,
  Checkbox,
  CheckIcon,
  DemoLabel,
  Dialog,
  type Listening,
  Notice,
  OpenDialog,
  PickOne,
  PinField,
  SelectField,
  SpokenLine,
  Switch,
  Tag,
  Talk,
  TextField,
  ToastProvider,
  useToast,
  Waiting,
  YourWords,
} from './index.ts';
import { control, Keep, reducedMotion, show } from './testing.tsx';

describe('Button', () => {
  test('is pressed by mouse, Enter and Space, and is registered', async () => {
    const press = vi.fn();
    const { controls } = show(<Button control={control('go')} label="Start practice" onClick={press} />);
    const button = screen.getByRole('button', { name: 'Start practice' });
    await userEvent.click(button);
    await userEvent.keyboard('{Enter} ');
    expect(press).toHaveBeenCalledTimes(3);
    expect(controls.get('go')).toMatchObject({ label: 'Start practice', kind: 'button', risk: 'safe' });
    expect(button.dataset.control).toBe('go');
  });

  test.each<[ButtonKind, string]>([
    ['clay', 'btn'],
    ['chalk', 'btn btn--chalk'],
    ['paper', 'btn btn--paper'],
    ['text', 'btn btn--text'],
    ['final', 'btn btn--final'],
  ])('%s looks like the design', (kind, className) => {
    show(<Button control={control('a')} label="Delete this attempt" kind={kind} />);
    const button = screen.getByRole('button', { name: 'Delete this attempt' });
    expect(button.className).toBe(className);
    expect(button.querySelector('svg') !== null).toBe(kind === 'final');
  });

  test('off: cannot be pressed, and the control list knows why', async () => {
    const press = vi.fn();
    const { controls } = show(
      <Button control={control('send')} label="Send" disabledWhy="Nothing written yet" onClick={press} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(press).not.toHaveBeenCalled();
    expect(controls.get('send')?.disabledWhy).toBe('Nothing written yet');
  });

  test('a link goes somewhere, an icon alone has a spoken name, and the Copilot can ring it', () => {
    show(
      <>
        <Button control={control('a')} label="See it" href="/visits" kind="text" />
        <Button control={control('b')} label="Close" icon={CheckIcon} iconOnly guided />
      </>,
    );
    expect(screen.getByRole('link', { name: 'See it' }).getAttribute('href')).toBe('/visits');
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close.textContent).toBe('');
    expect(close.className).toContain('is-guided');
  });
});

describe('Talk', () => {
  const bar = (more: { onType?: () => void; onBreak?: () => void; off?: string } = {}) => (
    <Keep<Listening> start="off">
      {(listening, set) => (
        <Talk
          controls={{ talk: control('talk'), type: control('type'), pause: control('pause', 'change') }}
          listening={listening}
          onListening={set}
          loudness={() => 1}
          onType={more.onType ?? (() => {})}
          onBreak={more.onBreak ?? (() => {})}
          talkOffWhy={more.off}
        />
      )}
    </Keep>
  );
  const rest = () => screen.getByRole('button', { name: 'talk.hold' });
  const at = (type: string, time: number, init: object) => {
    const event = new (type.startsWith('key') ? KeyboardEvent : PointerEvent)(type, { bubbles: true, ...init });
    Object.defineProperty(event, 'timeStamp', { value: time });
    return event;
  };

  test.each([
    ['a thumb', 'pointerdown', 'pointerup', { button: 0 }],
    ['Space', 'keydown', 'keyup', { key: ' ' }],
    ['Enter', 'keydown', 'keyup', { key: 'Enter' }],
  ])('%s: held, it listens until let go. Pressed once, it keeps listening', (_name, down, up, init) => {
    show(bar());
    fireEvent(rest(), at(down, 1000, init));
    const held = screen.getByRole('button', { name: 'talk.listening' });
    expect(held.className).toContain('is-listening');
    expect(screen.getByText('talk.letGo')).toBeTruthy();
    fireEvent(held, at(up, 3000, init));
    expect(rest()).toBeTruthy();

    fireEvent(rest(), at(down, 5000, init));
    fireEvent(screen.getByRole('button', { name: 'talk.listening' }), at(up, 5100, init));
    const on = screen.getByRole('button', { name: 'talk.listeningOn' });
    expect(screen.getByText('talk.pressAgain').className).toBe('small');
    fireEvent(on, at(down, 9000, init));
    fireEvent(rest(), at(up, 9100, init));
    expect(rest()).toBeTruthy();
  });

  test('after a quick press Break stays, and pressing it says nothing about finishing', async () => {
    const onBreak = vi.fn();
    const onListening = vi.fn();
    const talk = (listening: Listening) => (
      <Talk
        controls={{ talk: control('talk'), type: control('type'), pause: control('pause', 'change') }}
        listening={listening}
        onListening={onListening}
        loudness={() => 1}
        onType={() => {}}
        onBreak={onBreak}
      />
    );
    const { unmount } = show(talk('on'));
    const pause = screen.getByRole('button', { name: 'talk.break' });
    expect(pause.querySelector('.narrow-only')?.textContent).toBe('talk.breakShort');
    await userEvent.click(pause);
    expect(onBreak).toHaveBeenCalledOnce();
    expect(onListening).not.toHaveBeenCalled();
    unmount();
    // Held, the thumb is on the talk button, and the words take its place.
    show(talk('held'));
    expect(screen.queryByRole('button', { name: 'talk.break' })).toBeNull();
  });

  test('a screen reader can press it', () => {
    show(bar());
    fireEvent.click(rest());
    expect(screen.getByRole('button', { name: 'talk.listeningOn' })).toBeTruthy();
  });

  test('INV-19 without a microphone, typing and the break still work', async () => {
    const onType = vi.fn();
    const onBreak = vi.fn();
    show(bar({ onType, onBreak, off: 'No microphone' }));
    expect(rest()).toHaveProperty('disabled', true);
    // The reason stands there for everybody.
    expect(screen.getByRole('button', { description: 'No microphone' })).toBe(rest());
    expect(screen.getByText('No microphone')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'talk.type' }));
    await userEvent.click(screen.getByRole('button', { name: 'talk.break' }));
    expect([onType.mock.calls.length, onBreak.mock.calls.length]).toEqual([1, 1]);
  });

  test('the wave has ten bars, and one steady bar with reduced motion', () => {
    const { container, unmount } = show(bar());
    fireEvent.click(rest());
    expect(container.querySelectorAll('.talk-wave i')).toHaveLength(10);
    unmount();
    reducedMotion();
    const again = show(bar());
    fireEvent.click(rest());
    expect(again.container.querySelectorAll('.talk-wave i')).toHaveLength(1);
  });
});

describe('Field', () => {
  test('has its name above and its help below', () => {
    show(
      <TextField control={control('id')} label="Your ID" help="On the card" value="PUNE-0142" onChange={() => {}} />,
    );
    const input = screen.getByRole('textbox', { name: 'Your ID', description: 'On the card' });
    expect(input).toHaveProperty('value', 'PUNE-0142');
  });

  test('an error comes after leaving the field, not while typing, and goes when it is put right', async () => {
    const check = (v: string) => (v === 'yes' ? undefined : 'Write yes.');
    show(
      <Keep start="">
        {(v, set) => <TextField control={control('a')} label="Answer" value={v} onChange={set} check={check} />}
      </Keep>,
    );
    const input = screen.getByRole('textbox', { name: 'Answer' });
    await userEvent.type(input, 'ye');
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.tab();
    expect(screen.getByRole('alert').textContent).toBe('Write yes.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await userEvent.type(input, 's');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('the PIN is one field: typing, pasting, letters left out, and never in the control list', async () => {
    const { controls, container } = show(
      <Keep start="">{(v, set) => <PinField control={control('pin')} label="PIN" value={v} onChange={set} />}</Keep>,
    );
    const input = screen.getByLabelText('pin.name PIN');
    await userEvent.type(input, '1a2');
    expect(input).toHaveProperty('value', '12');
    await userEvent.clear(input);
    await userEvent.paste('48 21 90 77');
    expect(input).toHaveProperty('value', '482190');
    expect(container.querySelectorAll('.pin-box')).toHaveLength(6);
    expect(container.textContent).not.toContain('4');
    expect(controls.get('pin')?.value).toBeUndefined();
  });

  test('a select says why an option cannot be chosen', () => {
    const options = [
      { value: 'hi', label: 'Hindi' },
      { value: 'mr', label: 'Marathi', disabledWhy: 'Not approved yet' },
    ];
    show(<SelectField control={control('l')} label="Language" value="hi" onChange={() => {}} options={options} />);
    expect(screen.getByRole('option', { name: 'Marathi. Not approved yet' })).toHaveProperty('disabled', true);
  });
});

describe('Choice', () => {
  const options = (n: number) => Array.from({ length: n }, (_, i) => ({ value: `${i}`, label: `Choice ${i}` }));

  test('up to five stand openly, more is a select', () => {
    show(<PickOne control={control('a')} label="Pick" options={options(5)} value="0" onChange={() => {}} />);
    expect(within(screen.getByRole('group', { name: 'Pick' })).getAllByRole('radio')).toHaveLength(5);
    show(<PickOne control={control('b')} label="Many" options={options(6)} value="0" onChange={() => {}} />);
    expect(screen.getByRole('combobox', { name: 'Many' })).toBeTruthy();
  });

  test('radios, checkboxes and switches work by pressing the row and by Space', async () => {
    const { controls } = show(
      <>
        <Keep start="0">
          {(v, set) => <PickOne control={control('r')} label="Pick" options={options(2)} value={v} onChange={set} />}
        </Keep>
        <Keep start={false}>{(v, set) => <Checkbox control={control('c')} label="Hindi" on={v} onChange={set} />}</Keep>
        <Keep start={true}>{(v, set) => <Switch control={control('s')} label="Send" on={v} onChange={set} />}</Keep>
      </>,
    );
    await userEvent.click(screen.getByText('Choice 1'));
    expect(controls.get('r')?.value).toBe('Choice 1');
    screen.getByRole('checkbox', { name: 'Hindi' }).focus();
    await userEvent.keyboard(' ');
    expect(controls.get('c')).toMatchObject({ value: 'on', kind: 'choice' });
    await userEvent.click(screen.getByText('Send'));
    expect(screen.getByRole('switch', { name: 'Send' })).toHaveProperty('checked', false);
    expect(controls.get('s')).toMatchObject({ value: 'off', kind: 'switch' });
  });
});

describe('Speaking', () => {
  test('INV-19 his words and his body are real text, in his language', () => {
    const { container } = show(
      <>
        <BodyCue>He looks up.</BodyCue>
        <SpokenLine who="Mr. Joshi" words="तिथली फरशी… ओली असते." lang="mr" turn={1} arriving />
      </>,
    );
    expect(screen.getByRole('status').textContent).toBe('He looks up.');
    expect(screen.getByText('तिथली फरशी… ओली असते.').lang).toBe('mr');
    expect(container.querySelector('.line')?.className).toBe('paper line line--left line--arriving');
  });

  test('strips tilt one way and then the other, and never in a list', () => {
    const { container } = show(
      <>
        <SpokenLine who="A" words="a" lang="en" turn={0} />
        <SpokenLine who="A" words="b" lang="en" turn={1} />
        <SpokenLine who="A" words="c" lang="en" />
      </>,
    );
    const names = [...container.querySelectorAll('.line')].map((l) => l.className);
    expect(names).toEqual(['paper line line--right', 'paper line line--left', 'paper line']);
  });

  const words = [{ text: 'main' }, { text: 'paas baith', others: ['paas bait', 'pass baith'] }];
  const yours = (corrected: boolean, onSwap = vi.fn(), onHold = vi.fn()) => (
    <YourWords
      words={words}
      lang="hi-Latn"
      controls={{ word: control('word'), fix: control('fix'), hold: control('hold') }}
      corrected={corrected}
      onSwap={onSwap}
      onFix={() => {}}
      sendingIn={1.5}
      onHold={onHold}
    />
  );

  test('an unsure word offers other hearings, by keyboard', async () => {
    const onSwap = vi.fn();
    const onHold = vi.fn();
    const { controls } = show(yours(false, onSwap, onHold));
    expect(screen.getByText('yourWords.sending 1.5')).toBeTruthy();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('paas baith');
    expect(onHold).toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(2);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onSwap).toHaveBeenCalledWith(1, 'pass baith');
    expect(controls.has('word.2')).toBe(true);
  });

  test('after one correction nothing can be changed, but a keyboard can still hold it', async () => {
    const onHold = vi.fn();
    show(yours(true, vi.fn(), onHold));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['yourWords.sending 1.5']);
    await userEvent.tab();
    expect(onHold).toHaveBeenCalled();
    expect(screen.getByRole('group').textContent).toContain('main paas baith');
  });
});

describe('Telling', () => {
  test('a safety notice is an alert with its action; another is a status', () => {
    show(
      <>
        <Notice
          title="This cannot help."
          safety
          action={{ control: control('call'), label: 'Call 112', kind: 'final' }}
        >
          Call 112.
        </Notice>
        <Notice title="You are offline.">Your words are safe.</Notice>
        <DemoLabel />
      </>,
    );
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Call 112' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('You are offline.Your words are safe.');
    expect(screen.getByText('notice.demo')).toBeTruthy();
  });

  const dialog = (publish = vi.fn()) => (
    <Dialog
      opener={{ control: control('open'), label: 'Publish' }}
      title="Publish this?"
      confirm={{ control: control('publish', 'critical'), label: 'Publish it', onClick: publish }}
      keep={{ control: control('keep'), label: 'Keep as approved' }}
    >
      It can never be changed.
    </Dialog>
  );

  test('a dialog opens on the question, closes with Esc, and gives focus back', async () => {
    const publish = vi.fn();
    const { controls } = show(dialog(publish));
    const opener = screen.getByRole('button', { name: 'Publish' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const box = await screen.findByRole('dialog', { name: 'Publish this?', description: 'It can never be changed.' });
    expect(document.activeElement).toBe(box);
    await userEvent.keyboard('{Enter}');
    expect(publish).not.toHaveBeenCalled();
    expect(controls.get('publish')?.risk).toBe('critical');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  test('one that the page opens stays until the page closes it, and gives the focus to where the page says', async () => {
    const onClose = vi.fn();
    const box = (once: boolean) => (
      <OpenDialog
        once={once}
        title="Remove Asha?"
        says="Her work stays."
        onClose={onClose}
        returnTo={() => document.querySelector<HTMLElement>('[data-control=row]')}
        acts={<Button control={control('remove', 'critical')} label="Remove Asha" />}
      >
        <p>Who takes over?</p>
      </OpenDialog>
    );
    const { unmount } = show(box(false));
    expect(screen.getByRole('dialog', { name: 'Remove Asha?', description: 'Her work stays.' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Asha' }));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
    onClose.mockClear();
    // It shows a code that is seen only once: neither a press beside it nor Esc closes it.
    show(box(true));
    const veil = document.querySelector('.veil');
    if (veil) await userEvent.click(veil, { pointerEventsCheck: 0 });
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('a dialog does what its button says, and closes', async () => {
    const publish = vi.fn();
    show(dialog(publish));
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Publish it' }));
    expect(publish).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('a toast stays 6 seconds, or while focused', () => {
    vi.useFakeTimers();
    function Page() {
      const toast = useToast();
      const action = { control: control('see'), label: 'See it' };
      return (
        <button type="button" onClick={() => toast({ text: 'Published.', action })}>
          go
        </button>
      );
    }
    show(
      <ToastProvider>
        <Page />
      </ToastProvider>,
    );
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const open = () => screen.queryByRole('button', { name: 'See it' });
    fireEvent.click(screen.getByText('go'));
    wait(5900);
    expect(open()).toBeTruthy();
    wait(200);
    expect(open()).toBeNull();

    fireEvent.click(screen.getByText('go'));
    wait(1000);
    act(() => open()?.focus());
    wait(20_000);
    expect(open()).toBeTruthy();
  });

  test('a toast stays while a finger rests on it', () => {
    vi.useFakeTimers();
    function Page() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast({ text: 'Published.' })}>
          go
        </button>
      );
    }
    const { container } = show(
      <ToastProvider>
        <Page />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('go'));
    const toast = () => container.ownerDocument.querySelector('.toast');
    fireEvent.pointerDown(toast() as Element);
    act(() => vi.advanceTimersByTime(20_000));
    expect(toast()).toBeTruthy();
  });

  test('waiting: nothing for a second, then the lamp and why, then how long', () => {
    vi.useFakeTimers();
    const { container } = show(<Waiting what="His house is waking up." howLong="About a minute." />);
    const status = screen.getByRole('status');
    act(() => vi.advanceTimersByTime(900));
    expect(status.textContent).toBe('');
    act(() => vi.advanceTimersByTime(200));
    expect(status.textContent).toBe('His house is waking up.');
    expect(container.querySelectorAll('.diya')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(9000));
    expect(status.textContent).toBe('His house is waking up. About a minute.');
  });

  test('a tag is an icon and a word', () => {
    show(
      <Tag icon={CheckIcon} tone="safety">
        Safety concern
      </Tag>,
    );
    expect(screen.getByText('Safety concern').className).toBe('tag tag--safety');
  });
});

describe('the control list', () => {
  test('a control carries its marks only when a list has registered it', () => {
    const { controls } = show(<Button control={control('go', 'critical')} label="Go" />);
    expect(controls.has('go')).toBe(true);
    expect(screen.getByRole('button').dataset).toMatchObject({ control: 'go', risk: 'critical' });
    cleanup();
    render(<Button control={control('go', 'critical')} label="Go" />);
    expect({ ...screen.getByRole('button').dataset }).toEqual({});
  });

  test('a password never gets into it', () => {
    const { controls } = show(
      <TextField control={control('p')} label="Password" type="password" value="a long secret" onChange={() => {}} />,
    );
    expect(controls.get('p')?.label).toBe('Password');
    expect(JSON.stringify(controls.get('p'))).not.toContain('secret');
  });
});
