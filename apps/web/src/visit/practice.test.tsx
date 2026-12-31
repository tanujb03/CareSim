// @vitest-environment happy-dom
import type { Me } from '@caresim/contracts';
import { namedControl } from '@caresim/copilot';
import { loadMessages } from '@caresim/lang';
import { ControlListProvider } from '@caresim/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import { Practice } from './practice.tsx';
import type { Attempt, Here, Said, Visit } from './visit.ts';

const went = vi.hoisted(() => [] as string[]);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: (to: string) => went.push(to) }) }));
/** Without the room: whatever is found here is there in plain words (INV-19). What the room is told is kept. */
const room = vi.hoisted(() => ({ told: {} as { cue?: string; beside?: boolean } }));
vi.mock('@caresim/scene', () => ({
  Room: (props: typeof room.told) => {
    room.told = props;
    return null;
  },
  warmthOf: (mood: number) => mood,
}));

/** Every control that was on the page. */
const controls = new Set<string>();
const list = {
  register: ({ id }: { id: string }) => {
    controls.add(id);
    return () => {};
  },
};

const id = (n: number) => `0193f2a0-7777-7abc-8def-01234567890${n}`;
const ATTEMPT: Attempt = {
  ...{ id: id(0), kind: 'free', mode: 'guided', status: 'active', n: 0, language: 'en', mood: 2, cue: 'wary' },
  ...{ description: 'He holds the towel and looks away.', spokenTurns: 0, briefing: 'A bath.', turns: [] },
  opening: { text: 'No, no. No bath.', cue: 'wary' },
  scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
  hint: 'He has not heard why you came.',
  nudge: { afterMs: 20_000, cue: 'looks_to_window', description: 'He looks at you, then at the window.' },
};
const turn = (n: number, more: object = {}): Attempt['turns'][number] => ({
  ...{ turnId: id(n), n, at: '2026-12-31T10:00:00.000Z', cue: 'looks_up', text: 'May I sit down?' },
  ...{ reply: { text: 'Sit, then.', language: 'en' }, ...more },
});

let show: (now: Partial<Here>) => Promise<void>;
let now: Here;
const said: Said[] = [];
/** What becomes of what is said. */
let end: { saved: () => void };
const visit = {
  now: () => now,
  say: (one: Said) =>
    new Promise<void>((saved) => {
      said.push(one);
      end = { saved };
    }),
  dropBack: vi.fn(),
  rest: vi.fn(async () => show({ resting: true, attempt: { ...now.attempt, status: 'paused' } })),
  goBack: vi.fn(async () => show({ resting: undefined, attempt: { ...now.attempt, status: 'active' } })),
  tryNow: vi.fn(),
  end: vi.fn(),
  quiet: vi.fn(async () => {}),
} as unknown as Visit;

/** What the page around it is told. */
const over: string[] = [];
const [isOver, onHelp] = [() => void over.push('over'), () => void over.push('help')];

let isWide = false;
async function open(attempt: Partial<Attempt> = {}) {
  now = { at: 'here', attempt: { ...ATTEMPT, ...attempt } };
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () => ({ matches: isWide, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
  const data = new QueryClient();
  const settings = { sound: true, sceneLevel: 'low', language: 'en' };
  data.setQueryData(ME.queryKey, { id: 'me', settings } as unknown as Me);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  const messages = await loadMessages('en');
  const page = () => (
    <QueryClientProvider client={data}>
      <Words language="en" messages={messages}>
        <ControlListProvider list={list}>
          <Practice now={now} visit={visit} onOver={isOver} onHelp={onHelp} />
        </ControlListProvider>
      </Words>
    </QueryClientProvider>
  );
  const { rerender } = render(page());
  show = async (next) => {
    now = { ...now, ...next };
    await act(async () => rerender(page()));
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  // Only the page. What the shell asks for by itself gets no answer here.
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  isWide = false;
  said.length = went.length = over.length = 0;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const field = () => screen.getByLabelText<HTMLInputElement>('What do you say?');
const type = (value: string) => act(async () => fireEvent.change(field(), { target: { value } }));
const key = (name: string, on: Element = document.body) => act(async () => fireEvent.keyDown(on, { key: name }));
const AT = '2026-12-31T10:00:00.000Z';
const DEMO = 'Demonstration content, not clinically reviewed';
const WORDS: Said = { text: 'May I sit down?', input: 'text' };

describe('while he waits for you', () => {
  test('INV-19 what he says and does is there in plain words, and what he does is read out first', async () => {
    await open();
    const cue = screen.getByText('He holds the towel and looks away.');
    const line = screen.getByText('No, no. No bath.');
    expect(cue.compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(line.closest('[aria-live=polite]')).not.toBeNull();
    expect(screen.getByText('He has not heard why you came.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mr. Joshi');
  });

  test('INV-11 every control of the page is closed to the Copilot', async () => {
    controls.clear();
    await open({ n: 1 });
    await press('Leave the visit');
    await press('Go back to him');
    await press('Type');
    await press('Take a break');
    expect(controls.size).toBe(14);
    for (const name of controls) expect(namedControl(name)?.closed, name).toBe(true);
  });

  test('INV-20 every view says that nobody has reviewed this', async () => {
    await open();
    expect(screen.getByText(DEMO)).toBeTruthy();
    await show({ saying: { said: WORDS } });
    expect(screen.getByText(DEMO)).toBeTruthy();
    await show({ saying: undefined });
    await press('Type');
    expect(screen.getByText(DEMO)).toBeTruthy();
    await press('Take a break');
    expect(screen.getByText(DEMO)).toBeTruthy();
    cleanup();
    await open({ status: 'completed', turns: [turn(1)] });
    expect(screen.getByText(DEMO)).toBeTruthy();
  });

  test('two minutes of silence: he moves once, says nothing, and nothing is sent', async () => {
    await open();
    await pass(19_000);
    expect(room.told.cue).toBe('wary');
    await pass(101_000);
    expect(room.told.cue).toBe('looks_to_window');
    expect(screen.getByText('He looks at you, then at the window.')).toBeTruthy();
    expect(document.querySelectorAll('.line')).toHaveLength(1);
    expect(screen.getByText('No, no. No bath.')).toBeTruthy();
    expect(said).toEqual([]);
  });

  test('somebody who types is not silent', async () => {
    await open();
    await press('Type');
    for (const text of ['M', 'Ma', 'May', 'May I']) {
      await type(text);
      await pass(15_000);
    }
    expect(room.told.cue).toBe('wary');
  });

  test('"him", "her" or "them" follows the figure', async () => {
    isWide = true;
    const scene = (...figures: string[]) => ({ scene: { ...ATTEMPT.scene, figures } });
    for (const [figures, who, level] of [
      [['joshi'], 'him', 'his'],
      [['fernandes'], 'her', 'her'],
      [['meera', 'mother'], 'them', 'their'],
    ] as const) {
      await open(scene(...figures));
      expect(screen.getByRole('button', { name: `Say it to ${who}` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Come down to ${level} level` })).toBeTruthy();
      cleanup();
    }
  });
});

describe('saying something', () => {
  test('on a phone the field opens with the focus, and closes once it is said', async () => {
    await open();
    await press('Type');
    expect(document.activeElement).toBe(field());
    await type('May I sit down?');
    await press('Say it to him');
    expect(said).toEqual([WORDS]);
    expect(screen.queryByLabelText('What do you say?')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Type' }));
  });

  test('on a laptop the field stays, and one may write on while he thinks', async () => {
    isWide = true;
    await open();
    await type('May I sit down?');
    await act(async () => fireEvent.submit(field()));
    await show({ saying: { said: WORDS } });
    expect(screen.getByText('May I sit down?')).toBeTruthy();
    await type('Or shall I');
    await act(async () => fireEvent.submit(field()));
    expect(said).toEqual([WORDS]);
    expect(field().value).toBe('Or shall I');
  });

  test('INV-08 words that could not be said come back into the field, with the reason and what was typed since', async () => {
    isWide = true;
    await open();
    await type('May I sit down?');
    await act(async () => fireEvent.submit(field()));
    expect(field().value).toBe('');
    await type('Or');
    await show({ back: { text: 'May I sit down?', error: new Error('no') } });
    expect(field().value).toBe('May I sit down? Or');
    expect(screen.getByRole('alert')).toBeTruthy();
    await type('');
    expect(visit.dropBack).toHaveBeenCalled();
  });

  test('INV-08 words kept from before the page was loaded again open the field on a phone, without a fault', async () => {
    await open();
    await show({ back: { text: 'May I sit down?' } });
    expect(field().value).toBe('May I sit down?');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('INV-08 his answer is shown only with the turn that is saved, and slides in', async () => {
    await open();
    await show({ saying: { said: WORDS } });
    expect(document.querySelector('.line')).toBeNull();
    await show({ saying: undefined, attempt: { ...now.attempt, n: 1, turns: [turn(1)] } });
    expect(document.querySelector('.line--arriving')?.textContent).toContain('Sit, then.');
  });

  test('what looks like a real number is not sent at first, and is sent at the second press', async () => {
    isWide = true;
    await open();
    await type('Call me on 98200 12345.');
    await press('Say it to him');
    expect(said).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('This looks like a real phone number');
    expect(document.activeElement).toBe(field());
    // Another number is another question.
    await type('Call me on 98200 99999.');
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Say it to him');
    expect(said).toEqual([]);
    await press('Say it to him');
    expect(said).toEqual([{ text: 'Call me on 98200 99999.', input: 'text' }]);
  });
});

describe('waiting for his answer', () => {
  const told = () => [...document.querySelectorAll('.visit-told')].map(({ textContent }) => textContent).join('');
  test('he looks down after 8 seconds and says nothing. After 15 the page tells the truth. Never a spinner', async () => {
    await open();
    await show({ saying: { said: WORDS } });
    await pass(7900);
    expect(room.told.cue).toBe('wary');
    await pass(200);
    expect(room.told.cue).toBe('looks_down');
    expect(screen.getByText('Mr. Joshi looks down.')).toBeTruthy();
    expect([document.querySelector('.line'), told()]).toEqual([null, '']);
    await pass(7000);
    expect(told()).toBe('Taking a moment. Your message is safe.');
    await pass(60_000);
    expect(told()).toBe('Taking a moment. Your message is safe.');
  });

  test('each trouble has its own words, and only services that fail for a minute get "Try again"', async () => {
    await open();
    await show({ saying: { said: WORDS, trouble: 'noConnection' } });
    expect(told()).toBe('Reconnecting');
    await show({ saying: { said: WORDS, trouble: 'cannotSave' } });
    expect(told()).toBe('We can’t save right now.');
    await show({ saying: { said: WORDS, trouble: 'usedUp' } });
    expect(told()).toBe('Practice is busy today.');
    await show({ saying: { said: WORDS, trouble: 'aiFails' } });
    await pass(30_000);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await pass(31_000);
    await press('Try again');
    expect(visit.tryNow).toHaveBeenCalledOnce();
  });

  test('a break begins at once, also in the middle of it', async () => {
    await open();
    await show({ saying: { said: WORDS, trouble: 'noConnection' } });
    await press('Break');
    expect(visit.rest).toHaveBeenCalledOnce();
    expect(document.activeElement?.textContent).toBe('Take your time');
    expect(told()).toBe('Reconnecting');
    await press('Go back to him');
    expect(screen.getByRole('button', { name: 'Type' })).toBeTruthy();
  });
});

describe('his level', () => {
  test('the button and the arrow down are the same, and one can stand up again', async () => {
    await open();
    await press('Come down to his level');
    expect(said).toEqual([{ body: [{ event: 'came_to_level', source: 'button' }] }]);
    await show({ saying: { said: said[0] as Said } });
    expect(room.told.beside).toBe(true);
    // He is not silent for it: what he said last stays.
    expect(screen.getByText('No, no. No bath.')).toBeTruthy();
    const came = turn(1, { text: undefined, reply: undefined, body: said[0]?.body });
    await show({ saying: undefined, attempt: { ...now.attempt, n: 1, turns: [came] } });
    await key('ArrowDown');
    expect(said).toHaveLength(1);
    await press('Stand up');
    expect(room.told.beside).toBe(false);
    await act(async () => end.saved());
    await key('ArrowDown');
    expect(said.at(-1)).toEqual({ body: [{ event: 'came_to_level', source: 'key' }] });
  });

  test('keys do nothing to somebody who is typing', async () => {
    isWide = true;
    await open();
    await type('b');
    await key('b', field());
    await key('ArrowDown', field());
    expect([said, vi.mocked(visit.rest).mock.calls]).toEqual([[], []]);
    await key('b');
    expect(visit.rest).toHaveBeenCalledOnce();
  });
});

describe('leaving', () => {
  const GONE = { n: 2, spokenTurns: 1, turns: [turn(1)] };
  const INDEPENDENT = { kind: 'assigned', mode: 'independent' } as const;
  const names = () => screen.getAllByRole('button').map(({ textContent }) => textContent);

  test('before anything has happened there is only "Leave", and nothing is used up', async () => {
    await open(INDEPENDENT);
    await press('Leave the visit');
    expect(document.activeElement?.textContent).toBe('Leave Mr. Joshi?');
    expect(names()).toEqual(['Leave', 'Go back to him']);
    expect(screen.queryByText(/uses one try/)).toBeNull();
    expect(visit.rest).not.toHaveBeenCalled();
    await press('Go back to him');
    expect(screen.getByRole('button', { name: 'Type' })).toBeTruthy();
    await press('Leave the visit');
    await key('Escape');
    expect(screen.queryByText('Leave Mr. Joshi?')).toBeNull();
  });

  test('it says that giving up uses a try only where the server would count one', async () => {
    const line = 'Giving up uses one try, because you have already spoken to him.';
    for (const [attempt, isSaid] of [
      [{ ...GONE, ...INDEPENDENT }, true],
      [{ ...GONE, ...INDEPENDENT, spokenTurns: 0 }, false],
      [{ ...GONE, kind: 'assigned', mode: 'guided' }, false],
      [{ ...GONE, kind: 'free', mode: 'free' }, false],
    ] as const) {
      await open(attempt);
      await press('Leave the visit');
      expect(names()).toEqual([
        ...['Keep my place', 'Go back to him'],
        ...['Finish now and see how it went', 'Give up this visit'],
      ]);
      expect(screen.queryByText(line) !== null).toBe(isSaid);
      cleanup();
    }
  });

  test('keeping the place pauses first, and then goes home', async () => {
    await open(GONE);
    await press('Leave the visit');
    await press('Keep my place');
    expect(visit.rest).toHaveBeenCalledOnce();
    expect(went).toEqual(['/']);
  });

  test('without a network the first press stays with what is not saved, and the second one goes', async () => {
    await open();
    await show({ saying: { said: WORDS, trouble: 'noConnection' } });
    vi.mocked(visit.rest).mockImplementationOnce(async () => {
      await show({ resting: true });
      return new Promise(() => {});
    });
    await press('Leave the visit');
    expect(screen.getByText(/Your last words are not saved yet/)).toBeTruthy();
    await press('Keep my place');
    await pass(3100);
    expect(went).toEqual([]);
    expect(screen.getByText('Reconnecting')).toBeTruthy();
    await press('Stop for today');
    expect(went).toEqual(['/']);
  });

  test('INV-10 finishing and giving up need a real press: one that a script makes does nothing', async () => {
    await open(GONE);
    await press('Leave the visit');
    await press('Give up this visit');
    await press('Finish now and see how it went');
    await pass(100);
    expect(visit.end).not.toHaveBeenCalled();
    expect([over, went]).toEqual([[], []]);
  });

  /** As the browser marks it when a person presses. */
  const pressForReal = async (name: string) => {
    const click = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(click, 'isTrusted', { value: true });
    await act(async () => void fireEvent(screen.getByRole('button', { name }), click));
  };

  test('INV-10 whoever goes back while the page still waits for his answer has changed their mind', async () => {
    const asked = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', asked);
    for (const [then, isSent] of [
      [undefined, true],
      ['Go back to him', false],
      ['Keep my place', false],
    ] as const) {
      for (const end of ['Finish now and see how it went', 'Give up this visit']) {
        asked.mockClear();
        let hasAnswered = () => {};
        vi.mocked(visit.quiet).mockImplementationOnce(() => new Promise((quiet) => (hasAnswered = quiet)));
        await open(GONE);
        await press('Leave the visit');
        await pressForReal(end);
        expect(asked).not.toHaveBeenCalled();
        if (then) await press(then);
        await act(async () => hasAnswered());
        await act(async () => void (await vi.waitFor(() => expect(asked).toHaveBeenCalledTimes(isSent ? 1 : 0))));
        cleanup();
      }
    }
  });

  test('INV-10 going back between the press and its code: nothing is ended', async () => {
    for (const [then, isEnded] of [
      [undefined, true],
      ['Go back to him', false],
      ['Keep my place', false],
    ] as const) {
      for (const end of ['Finish now and see how it went', 'Give up this visit']) {
        vi.mocked(visit.end).mockClear();
        let giveCode = () => {};
        const asked = vi.fn(
          () => new Promise((give) => (giveCode = () => give(Response.json({ code: 'the-code', expiresAt: AT })))),
        );
        vi.stubGlobal('fetch', asked);
        await open(GONE);
        await press('Leave the visit');
        await pressForReal(end);
        await act(async () => void (await vi.waitFor(() => expect(asked).toHaveBeenCalledOnce())));
        if (then) await press(then);
        await act(async () => giveCode());
        await pass(100);
        expect(vi.mocked(visit.end).mock.calls.length, `${end}, then ${then}`).toBe(isEnded ? 1 : 0);
        cleanup();
      }
    }
  });

  test('INV-10 while it waits, his answer cannot be saved: the page says what is lost, and they decide again', async () => {
    const asked = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', asked);
    for (const end of ['Finish now and see how it went', 'Give up this visit']) {
      asked.mockClear();
      vi.mocked(visit.quiet).mockImplementationOnce(() => show({ saying: { said: WORDS, trouble: 'cannotSave' } }));
      await open(GONE);
      await show({ saying: { said: WORDS } });
      await press('Leave the visit');
      expect(screen.queryByText(/Your last words are not saved yet/)).toBeNull();
      await pressForReal(end);
      await pass(100);
      expect(screen.getByText(/Your last words are not saved yet/)).toBeTruthy();
      expect(asked).not.toHaveBeenCalled();
      // Now they know it.
      await pressForReal(end);
      await act(async () => void (await vi.waitFor(() => expect(asked).toHaveBeenCalledOnce())));
      cleanup();
    }
  });

  test('the page stays until they are gone, and nothing on it can be pressed twice', async () => {
    await open(GONE);
    vi.mocked(visit.rest).mockImplementationOnce(async () => {
      await show({ resting: true });
      return new Promise(() => {});
    });
    await press('Leave the visit');
    await press('Keep my place');
    await press('Keep my place');
    await press('Go back to him');
    expect(screen.getByText('Leave Mr. Joshi?')).toBeTruthy();
    expect([went, vi.mocked(visit.rest).mock.calls.length]).toEqual([[], 1]);
  });

  test('going back, one is at the button that one came from', async () => {
    const at = () => document.activeElement?.getAttribute('data-control');
    await open(GONE);
    await press('Leave the visit');
    await press('Go back to him');
    expect(at()).toBe('practice.leave');
    await press('Break');
    await press('Go back to him');
    expect(at()).toBe('practice.break');
  });
});

describe('a break', () => {
  test('says whom to talk to: the trainer who set the visit, by name', async () => {
    const upset = () => screen.getByText('Did something here upset you?').parentElement?.textContent;
    await open({ status: 'paused', kind: 'assigned', trainers: ['Kavita'] });
    expect(upset()).toMatch(/Your trainer Kavita is a good first person to talk to\.$/);
    cleanup();
    await open({ status: 'paused' });
    expect(upset()).toMatch(/Your trainer is a good first person to talk to\.$/);
    cleanup();
    await open({ status: 'paused', kind: 'demo' });
    expect(screen.queryByText('Did something here upset you?')).toBeNull();
  });

  test('the way to real help is there, and leads on at once', async () => {
    await open({ status: 'paused' });
    await press('A real person needs help now');
    expect(over).toEqual(['help']);
  });
});

test('the light holds for 2 seconds, and then the visit is over', async () => {
  await open({ n: 1, turns: [turn(1)] });
  await show({ attempt: { ...now.attempt, status: 'completed', endedAs: 'good' } });
  await pass(1900);
  expect(over).toEqual([]);
  await pass(200);
  expect(over).toEqual(['over']);
});
