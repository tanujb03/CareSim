import { loadMessages } from '@caresim/lang';
import { expect, type Page } from '@playwright/test';
import { goInAs, openLanding, suggest, winHim } from './landing.ts';
import { type Staff, signIn, someTrainee } from './people.ts';
import { NEEDS_SCORES, openBatch, openQueue, openReview, REVIEWED, SCORED, STOPPED } from './reviews.ts';

const { recorded } = await loadMessages('en');

/** Two sign-in cards, on the page that shows them. Only an invitation leads there. */
export async function invite(page: Page, names: string[], who: Staff = 'anyManager') {
  await signIn(page, who);
  await page.goto('/centre/people/invite');
  await page.getByLabel('Batch', { exact: true }).selectOption('Weekend class');
  await page.getByLabel('Names, one on each line').fill(names.join('\n'));
  await page.getByRole('button', { name: `Invite ${names.length} trainee` }).click();
  await page.waitForURL('**/invite/cards');
}

/** A visit for everybody in Batch 3, a week from now. Ends on its own page. */
export async function setVisit(page: Page) {
  await page.goto('/assignments/new');
  await page.getByLabel('Which visit').selectOption('Mr. Joshi doesn’t want a bath (version 1)');
  await page.getByLabel('For', { exact: true }).selectOption('Everyone in Batch 3');
  await page.getByRole('checkbox', { name: 'Marathi', checked: true }).waitFor();
  await page.getByRole('button', { name: 'Open to Batch 3' }).click();
  await page.waitForURL(/\/assignments\/[0-9a-f-]{36}$/);
}

/** Finds somebody in People, and chooses what to do with them. */
export async function menuOf(page: Page, name: string, what: string) {
  await page.goto('/centre/people');
  await page.getByLabel('Search people').fill(name);
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await page.getByRole('menuitem', { name: what }).click();
}

/** A copy of Mr. Joshi's visit, open as a draft on its first page. The three scenarios themselves stay as they are. */
export async function copyScenario(
  page: Page,
  name: string,
  who: Staff = 'writer',
  example = 'Mr. Joshi doesn’t want a bath',
) {
  await signIn(page, who);
  await newFromExample(page, name, example);
}
/** The same by whoever is signed in already. */
export async function newFromExample(page: Page, name: string, example = 'Mr. Joshi doesn’t want a bath') {
  await page.goto('/scenarios');
  await page.getByRole('button', { name: 'New scenario' }).click();
  const box = page.getByRole('dialog', { name: 'New scenario' });
  await box.getByLabel('Start from an example').check();
  await box.getByLabel('Which one?').selectOption(example);
  await box.getByLabel('What is it called?').fill(name);
  await box.getByRole('button', { name: 'Make the draft' }).click();
  await page.waitForURL(/\/scenarios\/[0-9a-f-]{36}\/versions\/1\/people$/);
  await page.getByRole('heading', { name, level: 1 }).waitFor();
}

/** The draft that is open goes to a reviewer. Gives the address of the page where they decide. */
export async function sendForReview(page: Page, note = ''): Promise<string> {
  await page.getByRole('button', { name: 'Send for review' }).click();
  await page.getByLabel('What should the reviewer look at?').fill(note);
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByText('Sent. A content reviewer looks at it now.')).toBeFocused();
  const [, id, n] = /scenarios\/([\w-]+)\/versions\/(\d+)/.exec(page.url()) ?? [];
  return `/reviews/${id}/${n}`;
}

/** Everything that a reviewer ticks and writes before approving. */
export async function readyToApprove(page: Page, address: string) {
  await page.goto(address);
  await page.getByText('Nothing is broken.').waitFor();
  await page.getByLabel('Why', { exact: true }).fill('He is met as a person.');
  await page.getByRole('checkbox', { name: 'English' }).check();
  await tickLooks(page);
}
export async function tickLooks(page: Page) {
  const looks = page.getByRole('group', { name: 'Before you approve' }).getByRole('checkbox');
  await looks.first().waitFor();
  for (const one of await looks.all()) await one.check();
}
/** One that is approved, on the page where its author publishes it. */
export async function openApproved(page: Page, name: string) {
  await copyScenario(page, name);
  const address = await sendForReview(page);
  await signIn(page, 'anyReviewer');
  await readyToApprove(page, address);
  await page.getByRole('button', { name: 'Approve version 1' }).click();
  await page.getByText('Version 1 is approved.').waitFor();
  await signIn(page, 'writer');
  await page.goto(address.replace(/^\/reviews\/(.+)\/(\d+)$/, '/scenarios/$1/versions/$2'));
  await page.getByRole('button', { name: 'Publish version 1' }).waitFor();
}

/** Nothing shows the goal that is open on the page "Goals" any more. */
export async function untickAll(page: Page) {
  const ticked = page
    .getByRole('group', { name: 'A trainee shows this when they…' })
    .getByRole('checkbox', { checked: true });
  await ticked.first().waitFor();
  while ((await ticked.count()) > 0) await ticked.first().uncheck();
}

/** Opens the box for something in the menu of a scenario. */
async function askAbout(page: Page, who: Staff, title: string, what: string) {
  await signIn(page, who);
  await page.goto('/scenarios');
  await page.getByRole('button', { name: `More for ${title}` }).click();
  await page.getByRole('menuitem', { name: what }).click();
  await page.getByRole('dialog').waitFor();
}

const VISIT = '0193f2a0-7777-7abc-8def-012345678901';
const STARTED = '2026-12-24T10:40:00.000Z';
const ELSEWHERE = { id: VISIT, title: 'The bath', startedAt: STARTED, elsewhere: true };
const HERE = {
  ...{ id: VISIT, kind: 'free', mode: 'guided', status: 'active', n: 1, language: 'en', mood: 2, cue: 'wary' },
  ...{ description: 'He holds the towel and looks away.', briefing: 'A bath.', hint: 'Say why you came.' },
  opening: { text: 'No, no. No bath.', cue: 'wary' },
  scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
  spokenTurns: 1,
  turns: [
    {
      ...{ turnId: VISIT, n: 1, at: STARTED, text: 'May I come in?', cue: 'wary' },
      reply: { text: 'You are in already.', language: 'en' },
    },
  ],
};
/** A visit with an answer of our own. The real ones are in ../visit. */
async function openVisit(
  page: Page,
  answer: Record<string, unknown>,
  beat: object = { json: { status: answer.status, n: answer.n ?? 1 } },
) {
  await signIn(page, 'trainee');
  await page.route('**/api/v1/attempts/*', (route) => route.fulfill({ json: answer }));
  // The page asks after a few seconds whether the visit is still here. The real API knows nothing of this one.
  await page.route('**/api/v1/attempts/*/heartbeat', (route) => route.fulfill(beat));
  await page.goto(`/visit/${VISIT}`);
}
/** After it, on the address that it goes to by itself. */
const ENDING = 'He agrees to a towel bath in his room.';
const RATED = {
  ...{ status: 'partial', version: 1, selfRating: { answer: 3 }, missedSomething: false },
  ...{ wentWell: [], points: [], safety: [], criteria: [], tips: [], disagreements: [], trainerNotes: [] },
};
const SHAPES = ['half', 'bloom', 'droop', 'half', 'droop', 'bloom', 'bloom', 'knot'] as const;
const ORDER = {
  ...{ id: VISIT, turn: 5, title: 'You gave an order', quote: 'Get up. It is time to bathe.' },
  ...{ why: 'An order leaves little room to say yes.', instead: 'ask before acting' },
};
/** A visit with so many turns, and everything that can stand in the feedback. */
export const visitOf = (turns: number) => ({
  ...{ ending: ENDING, n: turns, spokenTurns: turns, kind: 'assigned', trainers: ['Kavita'] },
  garland: Array.from({ length: turns }, (_, i) => SHAPES[i % SHAPES.length]),
  turns: Array.from({ length: turns }, (_, i) => ({
    ...{ turnId: `${VISIT.slice(0, -2)}${i + 10}`, n: i + 1, at: STARTED, text: `What I said, ${i + 1}.`, cue: 'wary' },
    ...{
      reply: { text: 'Not today.', language: 'en' },
      events: i === 1 ? [] : [{ event: 'greeted', certainty: 'clear' }],
    },
  })),
});
export const FEEDBACK = {
  ...RATED,
  ...{ missedSomething: true, contentSuspended: true },
  wentWell: [
    { turn: 2, text: 'You came down to eye level.' },
    { turn: 6, text: 'You asked an open question.', quote: 'What worries you?' },
  ],
  points: [
    { ...ORDER, better: 'Grandfather, shall we go for a bath in a little while?' },
    { ...ORDER, id: VISIT.replace('01', '02'), turn: 3, title: 'You hurried', quote: 'Quick, quick.' },
  ],
  safety: [{ turn: 8, quote: 'I am holding your arm now.', text: 'Nobody may be held or moved against their will.' }],
  pathNotTaken: {
    moments: [
      {
        ...{ turn: 5, didText: 'You gave an order', betterText: 'If you had asked permission' },
        ...{ trustBefore: 4, trustAfter: 2, trustCould: 5, stepsAfter: 5, stepsCould: 4 },
      },
    ],
  },
};
/** How it went, with all of it. */
export const openFeedback = (page: Page, turns = 8, more: object = {}) =>
  openAfter(page, visitOf(turns), { ...FEEDBACK, ...more }, 'Back to visits');
/** `answer`: what the feedback says. Without one, how it went is still to be asked. */
async function openAfter(
  page: Page,
  more: object = {},
  answer: object = { selfRatingNeeded: true },
  home = 'Go to my visits',
) {
  await page.route('**/api/v1/attempts/*/debrief', (route) => route.fulfill({ json: answer }));
  await openVisit(page, { ...HERE, status: 'completed', ...more });
  await page.waitForURL('**/after');
  await page.getByRole('link', { name: home }).waitFor();
}

const day = (from: number) => new Date(Date.now() + from * 86_400_000 + 19_800_000).toISOString().slice(0, 10);
/** A visit that was set, as a trainee gets it. The titles are those of content/scenarios. */
export const setFor = (n: number, more: object = {}) => ({
  ...{ id: `0193f2a0-7777-7abc-8def-0123456790${String(n).padStart(2, '0')}`, rev: 1, status: 'open', version: 1 },
  ...{ title: 'Mr. Joshi doesn’t want a bath', batchId: VISIT, mode: 'guided', languages: ['en', 'hi', 'mr'] },
  ...{ inputs: 'both', camera: 'off', supervised: false, hints: true, due: day(3), myStatus: 'not_started' },
  ...{ people: [{ name: 'Mr. Joshi', age: 78 }], practise: ['Asks before acting', 'Finds out why'] },
  ...{ trainers: ['Kavita Pawar'], recorded: [recorded.words, recorded.device] },
  ...more,
});
export const INDEPENDENT = {
  ...{ mode: 'independent', hints: false, limit: 3, attemptsLeft: 2 },
  recorded: [recorded.words, recorded.device, recorded.typing],
};
const TABLET = { title: 'The extra tablet', people: [{ name: 'Meera', age: 48 }] };
/** The page of one's visits, with these. */
export async function openVisits(page: Page, visits: object[]) {
  await signIn(page, 'trainee');
  await page.route('**/api/v1/assignments?**', (route) => route.fulfill({ json: { items: visits } }));
  await page.goto('/visits');
}
/** Before one of them. */
export async function openBriefing(page: Page, more: object = {}) {
  const visit = setFor(1, {
    briefing: 'He lives with his son’s family in Pune.',
    contentNote: 'Includes: dementia.',
    ...more,
  });
  await signIn(page, 'trainee');
  await page.route(`**/api/v1/assignments/${visit.id}`, (route) => route.fulfill({ json: visit }));
  await page.goto(`/visits/${visit.id}`);
}
const SET = setFor(1).id;
const LIBRARY = [
  {
    ...{
      scenarioId: VISIT,
      title: 'Found on the floor',
      briefing: 'She lives alone.',
      open: true,
      practise: ['Gets help'],
    },
    ...{ languages: ['en', 'hi'], people: [{ name: 'Mrs. Fernandes', age: 81 }], contentNote: 'Includes: a fall.' },
  },
  {
    ...{ scenarioId: SET, title: 'Mr. Joshi doesn’t want a bath', briefing: 'He lives in Pune.', open: false },
    ...{ languages: ['hi', 'mr'], people: [{ name: 'Mr. Joshi', age: 78 }], practise: [] },
    whyClosed: 'Free practice is closed until your independent visit is done.',
  },
];
export async function openPractise(page: Page, path = '/practise', items: object[] = LIBRARY) {
  await signIn(page, 'trainee');
  await page.route('**/api/v1/library?**', (route) => route.fulfill({ json: { items } }));
  await page.goto(path);
}

/**
 * How to open every built page, in each of its states that shows other controls. A test fails when a built page is not
 * here, so a new screen cannot be forgotten.
 */
export const PAGES: Record<string, Record<string, (page: Page) => Promise<void>>> = {
  '/': {
    'for somebody new': async (page) => openLanding(page),
    'while he is spoken to': async (page) => {
      await openLanding(page, { isAlone: true });
      await suggest(page, 'Ask how he is feeling', 'No, no. I don’t want a bath.');
    },
    'after the last line': async (page) => {
      await openLanding(page, { isAlone: true });
      await winHim(page);
    },
    'with somebody in danger': async (page) => {
      await openLanding(page);
      await page.getByLabel('What do you say to him?').fill('I am having a heart attack');
      await page.getByRole('button', { name: 'Say it' }).click();
      await page.getByRole('link', { name: 'Call 112' }).or(page.getByText('Call 112')).first().waitFor();
    },
    'as a trainee': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/');
      await page.waitForURL('**/visits');
      await page.getByRole('navigation').waitFor();
    },
  },
  '/look-around': {
    'for somebody new': async (page) => {
      await page.goto('/look-around');
      await page.getByRole('heading', { name: 'Whose day would you like to see?' }).waitFor();
    },
    'and inside, with the band of a guest': async (page) => {
      await goInAs(page, 'A trainer');
      await page.getByRole('link', { name: /^Open .* visit$/ }).waitFor();
    },
  },
  '/visits': {
    'as a trainee': async (page) => {
      await openVisits(page, []);
      await page.getByRole('heading', { name: 'Nobody is expecting you today' }).waitFor();
    },
    'with one begun, one late, one without a try, and one that is done': async (page) => {
      await openVisits(page, [
        setFor(1, { ...TABLET, ...INDEPENDENT, due: day(-2) }),
        setFor(2, { myStatus: 'open', openAttemptId: VISIT }),
        setFor(3, { title: 'Found on the floor', ...INDEPENDENT, attemptsLeft: 0 }),
        setFor(4, { title: 'He asks where his wife is', myStatus: 'done' }),
      ]);
      await page.getByRole('heading', { name: 'Two people are expecting you' }).waitFor();
    },
    'with twelve': async (page) => {
      await openVisits(
        page,
        Array.from({ length: 12 }, (_, n) => setFor(n, { due: day(n) })),
      );
      await page.getByRole('heading', { name: '12 people are expecting you' }).waitFor();
    },
    'as a trainer, who may not': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/visits');
      await page.getByText('This page belongs to trainees').waitFor();
    },
    'when nobody answers': async (page) => {
      await page.route('**/api/v1/**', (route) => route.abort());
      await page.goto('/visits');
      await page.getByText('The house has gone quiet').waitFor();
    },
  },
  '/visits/[id]': {
    guided: async (page) => {
      await openBriefing(page);
      await page.getByRole('heading', { name: 'Mr. Joshi, 78' }).waitFor();
    },
    'choosing a language': async (page) => {
      await openBriefing(page);
      await page.getByRole('button', { name: 'Change' }).click();
      await page.getByRole('radio', { name: 'Marathi' }).waitFor();
    },
    'with the class code': async (page) => {
      await openBriefing(page, { ...INDEPENDENT, supervised: true });
      await page.getByLabel('Class code').waitFor();
    },
    closed: async (page) => {
      await openBriefing(page, { status: 'closed' });
      await page.getByText('Your trainer has closed this. Ask them if you need it open again.').waitFor();
    },
    'with no try left': async (page) => {
      await openBriefing(page, { ...INDEPENDENT, attemptsLeft: 0 });
      await page.getByRole('button', { name: 'Knock and go in' }).waitFor({ state: 'detached' });
      await page.getByText('Demonstration content, not clinically reviewed').first().waitFor();
    },
  },
  '/practise': {
    'with an open and a shut door': async (page) => {
      await openPractise(page);
      await page.getByText('Found on the floor').first().waitFor();
    },
    'with nothing': async (page) => {
      await openPractise(page, '/practise', []);
      await page.getByText('There is nobody to visit yet').waitFor();
    },
  },
  '/practise/[id]': {
    open: async (page) => {
      await openPractise(page, `/practise/${VISIT}`);
      await page.getByRole('heading', { name: 'Mrs. Fernandes, 81' }).waitFor();
    },
    shut: async (page) => {
      await openPractise(page, `/practise/${SET}`);
      await page.getByRole('heading', { name: 'Mr. Joshi, 78' }).waitFor();
    },
  },
  '/visit/[id]/after/path': {
    'one moment': async (page) => {
      await openFeedback(page);
      await page.getByRole('button', { name: 'Compare the two paths' }).click();
      await page.getByRole('heading', { name: 'If you had asked permission' }).waitFor();
    },
    'no better path': async (page) => {
      await openFeedback(page, 5, { pathNotTaken: { nothingBetter: true } });
      await page.goto(`/visit/${VISIT}/after/path`);
      await page.getByText('There was no better path.').waitFor();
    },
  },
  '/visit/[id]/after': {
    'with the ending of the scenario': async (page) => {
      await openAfter(page, { ending: ENDING, mood: 4, cue: 'looks_up' });
      await page.getByRole('radio', { name: 'Mixed' }).waitFor();
    },
    'without an answer to how it went': async (page) => {
      await openAfter(page, { endedAs: 'poor', ending: 'He turns to the wall.', mood: 0 });
      await page.getByRole('button', { name: 'Show me' }).click();
      await page.getByRole('group', { name: 'How do you think it went?' }).waitFor();
    },
    'while the visit is read': async (page) => {
      await openAfter(page, {}, { ...RATED, status: 'preparing' });
      await page.getByText('Reading your visit.').waitFor();
    },
    'when nobody said a word': async (page) => {
      const more = { kind: 'assigned', mode: 'independent', spokenTurns: 0 };
      await openAfter(page, more, { status: 'ready', version: 1, nothingSaid: true });
      await page.getByText('It did not use up a try.').waitFor();
    },
    'how it went': async (page) => {
      await openFeedback(page, 12);
      await page.getByRole('button', { name: 'Turn 2. Trust rose.' }).click();
      await page.getByText('What I said, 2.').waitFor();
    },
    'disagreeing with a point': async (page) => {
      await openFeedback(page);
      await page.getByRole('button', { name: 'I disagree' }).click();
      await page.getByRole('button', { name: 'Send to Kavita' }).click();
      await page.getByRole('dialog').getByRole('alert').waitFor();
    },
    'reading what was said': async (page) => {
      await openAfter(page, {}, { ...RATED, status: 'preparing' });
      await page.getByText('Thank you. Your answer is saved.').waitFor();
      await page.getByRole('button', { name: 'Read the conversation' }).click();
      await page.getByText('May I come in?').waitFor();
    },
  },
  '/visit/[id]/stop': {
    'after a press on the link': async (page) => {
      const json = { ...HERE, status: 'stopped' };
      await page.route('**/api/v1/attempts/*/pause', (route) => route.fulfill({ json }));
      await openVisit(page, { ...HERE, status: 'paused' });
      await page.getByRole('button', { name: 'A real person needs help now' }).click();
      await page.getByText('Your visit has stopped. It does not use up a try.').waitFor();
      await page.waitForURL('**/stop');
    },
    'after words that hurt': async (page) => {
      const turns = [{ ...HERE.turns[0], reply: undefined }];
      await openVisit(page, { ...HERE, kind: 'assigned', status: 'stopped', turns });
      await page.getByText('Your trainer is told that it stopped.').waitFor();
      await page.waitForURL('**/stop');
    },
  },
  '/visit/[id]': {
    'on another device': async (page) => {
      await openVisit(page, ELSEWHERE);
      await page.getByRole('heading', { name: 'This visit is open somewhere else' }).waitFor();
    },
    'after a wrong PIN': async (page) => {
      const wrong = { code: 'BAD_CREDENTIALS', message: '', retry: 'no', requestId: 'x', details: { triesLeft: 4 } };
      await page.route('**/api/v1/attempts/*/device', (route) => route.fulfill({ status: 401, json: wrong }));
      await openVisit(page, ELSEWHERE);
      await page.getByLabel('Why are you moving it?').selectOption('The network failed');
      await page.getByLabel('Your PIN').fill('111222');
      await page.getByRole('button', { name: 'Bring it here' }).click();
      await page.getByText('This is not your PIN').waitFor();
    },
    'without a reason or a PIN': async (page) => {
      await openVisit(page, ELSEWHERE);
      await page.getByRole('button', { name: 'Bring it here' }).click();
      await page.getByText('Something is missing').first().waitFor();
    },
    'from a tab of this browser that is closed': async (page) => {
      await openVisit(page, { ...ELSEWHERE, sameBrowser: true });
      await page.getByRole('button', { name: 'Carry on' }).waitFor();
    },
    'on this device': async (page) => {
      await openVisit(page, HERE);
      await page.getByText('Say why you came.').waitFor();
    },
    'typing what looks like a real number': async (page) => {
      await openVisit(page, HERE);
      const open = page.getByRole('button', { name: 'Type' });
      // On a laptop the field is there already.
      await page.getByRole('button', { name: 'Leave the visit' }).waitFor();
      if (await open.isVisible()) await open.click();
      await page.getByLabel('What do you say?').fill('Call 98200 12345.');
      await page.getByRole('button', { name: 'Say it to him' }).click();
      await page.getByText('This looks like a real phone number').waitFor();
    },
    'without a connection, in the middle of a turn': async (page) => {
      await page.route('**/api/v1/attempts/*/turns', (route) => route.abort());
      await openVisit(page, HERE);
      await page.getByRole('button', { name: 'Come down to his level' }).waitFor();
      const open = page.getByRole('button', { name: 'Type' });
      if (await open.isVisible()) await open.click();
      await page.getByLabel('What do you say?').fill('May I sit down?');
      await page.getByRole('button', { name: 'Say it to him' }).click();
      await page.getByText('Reconnecting').waitFor();
    },
    'on a break': async (page) => {
      await openVisit(page, { ...HERE, status: 'paused' });
      await page.getByRole('button', { name: 'A real person needs help now' }).waitFor();
    },
    leaving: async (page) => {
      await openVisit(page, { ...HERE, kind: 'assigned', mode: 'independent', hint: undefined });
      await page.getByRole('button', { name: 'Leave the visit' }).click();
      await page.getByText('Giving up uses one try, because you have already spoken to him.').waitFor();
    },
    'leaving before the first words': async (page) => {
      await openVisit(page, { ...HERE, n: 0, spokenTurns: 0, turns: [] });
      await page.getByRole('button', { name: 'Leave the visit' }).click();
      await page.getByRole('button', { name: 'Leave', exact: true }).waitFor();
    },
    'after it moved away': async (page) => {
      const moved = { code: 'DEVICE_MOVED', message: '', retry: 'no', requestId: 'x', details: { at: STARTED } };
      await openVisit(page, HERE, { status: 409, json: moved });
      await page.getByText('Say why you came.').waitFor();
      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
      await page.getByRole('heading', { name: /^This visit moved to another device at / }).waitFor();
    },
    'in another tab': async (page) => {
      await openVisit(page, HERE);
      await page.getByText('Say why you came.').waitFor();
      const first = await page.context().newPage();
      await first.goto('/sign-in');
      // The other tab takes the visit as soon as this one lets go of it.
      const url = page.url();
      await first.evaluate(
        (name) => {
          void navigator.locks.request(name, () => new Promise(() => {}));
        },
        `caresim.visit.${url.split('/').at(-1)}`,
      );
      await page.goto('/visits');
      await page.goto(url);
      await page.getByRole('heading', { name: 'This visit is open in another tab' }).waitFor();
    },
  },
  '/sign-in': {
    'as it opens': async (page) => {
      await page.goto('/sign-in');
      await page.getByRole('heading', { name: 'Come in' }).waitFor();
    },
    'for staff': async (page) => {
      await page.goto('/sign-in');
      await page.getByLabel('Your ID').fill('kavita@example.org');
      await page.getByLabel('Password').waitFor();
    },
    'after a wrong PIN': async (page) => {
      await page.goto('/sign-in');
      await page.getByLabel('Your ID').fill(someTrainee());
      await page.getByLabel('PIN, 6 digits').fill('111222');
      await page.getByRole('button', { name: 'Open the door' }).click();
      await page.getByText('That ID and PIN don’t match').waitFor();
    },
  },
  '/activate': {
    'as it opens': async (page) => {
      await page.goto('/activate');
      await page.getByRole('heading', { name: 'Welcome. Choose a PIN' }).waitFor();
    },
    'after a wrong code': async (page) => {
      await page.goto('/activate');
      await page.getByLabel('Your ID').fill(someTrainee());
      await page.getByLabel('Code from your trainer').fill('AAA222');
      await page.getByLabel('New PIN, 6 digits').fill('730164');
      await page.getByLabel('I am 18 or older').check();
      await page.getByRole('button', { name: 'Save my PIN' }).click();
      await page.getByText('That code no longer works').waitFor();
    },
  },
  '/welcome': {
    'as it opens': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/welcome');
      await page.getByRole('radio', { name: 'English' }).first().waitFor();
    },
  },
  '/welcome/privacy': {
    'as it opens': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/welcome/privacy');
      await page.getByRole('heading', { name: 'Who helps' }).waitFor();
    },
  },
  '/me': {
    'as a trainee, with every choice open': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/me');
      for (const name of ['Day or evening', 'Room quality'])
        await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await page.getByText('Still pictures').waitFor();
    },
    'as somebody in two centres': async (page) => {
      await signIn(page, 'both');
      await page.goto('/me');
      await page.getByRole('radio').first().waitFor();
    },
  },
  '/me/security': {
    'as a trainee': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/me/security');
      await page.getByText('This laptop').waitFor();
    },
    'as a trainer': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/me/security');
      await page.getByText('This laptop').waitFor();
    },
  },
  '/centre/people': {
    'as it opens': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people');
      await page
        .getByRole('button', { name: /^More for/ })
        .first()
        .waitFor();
    },
    'staff who were invited, with what to do about a code': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people');
      await page.getByLabel('Search people').fill('Rajesh');
      await page.getByText('Code not working? Invite them as a trainee first.').waitFor();
    },
    'with the menu of one person': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people');
      await page.getByRole('button', { name: 'More for Tara Mane' }).click();
      await page.getByRole('menuitem', { name: 'New sign-in code' }).waitFor();
    },
    'correcting a name': async (page) => {
      await signIn(page, 'anyManager');
      await menuOf(page, 'Lalita Pol', 'Correct the name');
      await page.getByRole('button', { name: 'Save' }).waitFor();
    },
    'moving a trainee of two batches': async (page) => {
      await signIn(page, 'anyManager');
      await menuOf(page, 'Usha Rege', 'Move to another batch');
      await page.getByLabel('Which batch do they leave?').waitFor();
    },
    'after a move that stopped halfway': async (page) => {
      await signIn(page, 'anyManager');
      await menuOf(page, 'Lalita Pol', 'Move to another batch');
      // Nothing is changed: the first answer is made up here, and so is the second.
      const wrong = { code: 'INVALID_STATE', message: '', retry: 'no', requestId: 'x' };
      let sent = 0;
      await page.route('**/api/v1/batches/*', (route) => {
        if (route.request().method() === 'GET') return route.continue();
        sent += 1;
        return sent === 1 ? route.fulfill({ json: {} }) : route.fulfill({ status: 409, json: wrong });
      });
      await page.getByRole('dialog').getByLabel('Batch').selectOption('South class');
      await page.getByRole('button', { name: 'Move Lalita' }).click();
      await page.getByRole('button', { name: 'Take them out of North class' }).waitFor();
    },
    'asking what somebody should do': async (page) => {
      await signIn(page, 'anyManager');
      await menuOf(page, 'Tara Mane', 'Change what they do');
      await page.getByRole('dialog', { name: 'What should Tara do?' }).waitFor();
    },
    'asking whether to remove a trainer': async (page) => {
      await signIn(page, 'anyManager');
      await menuOf(page, 'Meera Kulkarni', 'Remove, and hand over their work');
      await page.getByLabel('Who takes over their batches?').waitFor();
    },
    'as a trainer, who may not': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/centre/people');
      await page.getByText('This page belongs to centre managers').waitFor();
    },
  },
  '/centre/people/invite': {
    'as it opens': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people/invite');
      await page.getByLabel('Names, one on each line').waitFor();
    },
    'with a line that is wrong': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people/invite');
      await page.getByLabel('They will be').selectOption('Trainers');
      await page.getByLabel('Email addresses, one on each line').fill('Rajesh Kale');
      await page.getByRole('button', { name: 'Invite 1 trainer' }).click();
      await page.getByText('this is not an email address').waitFor();
    },
  },
  '/centre/people/invite/cards': {
    'loaded again': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/people/invite/cards');
      await page.getByRole('heading', { name: 'These codes are gone' }).waitFor();
    },
    'with two cards': async (page) => {
      await invite(page, ['आशा पवार', 'Rohit More']);
      await page.getByRole('heading', { name: '2 cards to hand out' }).waitFor();
    },
    'asking before leaving': async (page) => {
      await invite(page, ['सना कुरेशी']);
      await page.getByRole('link', { name: 'Done' }).click();
      await page.getByRole('dialog', { name: 'Leave without printing?' }).waitFor();
    },
  },
  '/assignments': {
    'as it opens': async (page) => {
      await signIn(page, 'trainer');
      await setVisit(page);
      await page.goto('/assignments');
      await page.getByRole('link', { name: 'Open this one' }).waitFor();
      await page
        .getByText(/^\d+ of \d+$/)
        .first()
        .waitFor();
    },
    'with nothing set yet': async (page) => {
      await signIn(page, 'both');
      await page.goto('/assignments');
      await page.getByRole('heading', { name: 'Set your first visit' }).waitFor();
    },
    'as a manager, who may not': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/assignments');
      await page.getByText('This page belongs to trainers').waitFor();
    },
  },
  '/assignments/new': {
    'as it opens': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/assignments/new');
      await page.getByRole('checkbox', { name: 'Hindi', checked: true }).waitFor();
      await page.getByRole('button', { name: /^Open to Batch/ }).waitFor();
    },
    'an independent one for some people': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/assignments/new');
      await page.getByRole('radio', { name: /^Independent/ }).check();
      await page.getByLabel('For', { exact: true }).selectOption('Some people in Batch 3');
      await page.getByLabel('Camera', { exact: true }).selectOption('Count people, and one photo at the start');
      await page.getByRole('checkbox', { name: 'Nasreen Gaikwad' }).waitFor();
      await page.getByRole('button', { name: 'Save as draft' }).click();
      await page.getByRole('alert').getByText('Choose at least one person.').waitFor();
    },
    'with the calendar open': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/assignments/new');
      await page.getByRole('button', { name: /^Due/ }).click();
      await page.getByRole('grid').first().waitFor();
    },
  },
  '/assignments/[id]': {
    'as it opens': async (page) => {
      await signIn(page, 'trainer');
      await setVisit(page);
      await page.getByRole('button', { name: 'Give more time to Nasreen Gaikwad' }).waitFor();
    },
    'giving one person more time': async (page) => {
      await signIn(page, 'trainer');
      await setVisit(page);
      await page.getByRole('button', { name: 'Give more time to Nasreen Gaikwad' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).waitFor();
    },
  },
  '/centre/batches': {
    'as it opens': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/batches');
      await page.getByRole('button', { name: 'Save' }).waitFor();
      await page.getByRole('checkbox', { name: 'Kavita Deshmukh' }).waitFor();
    },
    'with a new one begun': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/batches');
      await page.getByRole('button', { name: 'New batch' }).click();
      await page.getByRole('heading', { name: 'New batch' }).waitFor();
    },
    'asking whether to archive one': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/batches');
      await page.getByRole('row', { name: /^Rainy class/ }).click();
      await page.getByRole('button', { name: 'Archive Rainy class' }).click();
      await page.getByRole('dialog', { name: 'Archive Rainy class?' }).waitFor();
    },
  },
  '/centre/settings': {
    'as it opens': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/settings');
      await page.getByRole('checkbox', { name: 'Marathi' }).waitFor();
    },
    'keeping visits for less time': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/settings');
      await page.getByLabel('Keep visits for').selectOption('6');
      await page.getByText('older than 6 months will be removed').waitFor();
    },
  },
  '/centre/activity': {
    'with a line open': async (page) => {
      await invite(page, ['लता साळुंखे']);
      await page.goto('/centre/activity');
      await page
        .getByRole('row', { name: /Invited लता साळुंखे/ })
        .first()
        .click();
      await page.getByText('After').first().waitFor();
    },
    'with the calendar open': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/activity');
      await page.getByRole('button', { name: /^From/ }).click();
      await page.getByRole('grid').first().waitFor();
    },
  },
  '/batches': {
    'as somebody without a batch': async (page) => {
      await signIn(page, 'both');
      await page.goto('/batches');
      await page.getByText('You have no batch yet').waitFor();
    },
  },
  '/batches/[id]': {
    'as a trainer': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/batches');
      await page.waitForURL('**/batches/*');
      await page
        .getByRole('button', { name: /^New sign-in code/ })
        .first()
        .waitFor();
    },
    'with its numbers': (page) => openBatch(page, 'trainer'),
    'as a manager': (page) => openBatch(page, 'anyManager'),
    'with fewer than five people': (page) => openBatch(page, 'trainer', 4),
    'with whose visits missed a goal': async (page) => {
      await openBatch(page, 'trainer');
      await page.getByRole('button', { name: 'Whose visits: Finds out why he refuses' }).click();
      await page.getByRole('link', { name: 'Open Imran Shaikh’s visit' }).waitFor();
    },
    'with one person': async (page) => {
      await openBatch(page, 'trainer');
      await page.getByRole('row', { name: /Yesterday/ }).click();
      await page.getByText('3 finished visits').waitFor();
    },
    'with a new code': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/batches');
      await page.getByRole('button', { name: 'New sign-in code: Nasreen Gaikwad' }).click();
      await page.getByRole('dialog', { name: 'Nasreen’s new code' }).waitFor();
    },
  },
  '/messages': {
    'with nothing in it': async (page) => {
      await signIn(page, 'nobodysTrainee');
      await page.goto('/messages');
      await page.getByText('Nothing new').waitFor();
    },
    'with two': async (page) => {
      await signIn(page, 'trainee');
      const at = new Date(Date.now() - 7_200_000).toISOString();
      const one = { kind: 'visit_ready', text: 'A new visit is ready', link: '/visits', at, read: false };
      const items = [
        { ...one, id: '1', about: 'The extra tablet' },
        { ...one, id: '2', read: true },
      ];
      await page.route('**/api/v1/notifications?*', (route) => route.fulfill({ json: { items } }));
      await page.goto('/messages');
      await page.getByText('The extra tablet, 2 hours ago').waitFor();
    },
  },
  '/scenarios': {
    'as a trainer': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios');
      await page.getByRole('row', { name: /Mr. Joshi doesn’t want a bath/ }).waitFor();
    },
    'as a trainee, who may not': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/scenarios');
      await page.getByText('This page belongs to people who write or review scenarios').waitFor();
    },
    'with the box for a new one': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios');
      await page.getByRole('button', { name: 'New scenario' }).click();
      await page.getByLabel('Copy a scenario').check();
      await page.getByLabel('Which one?').waitFor();
    },
    'pausing one': async (page) => {
      await askAbout(page, 'trainer', 'The extra tablet', 'Pause');
    },
    'retiring one': async (page) => {
      await askAbout(page, 'anyManager', 'The extra tablet', 'Retire');
    },
    'throwing away a draft': async (page) => {
      // Several tests open this, and each needs a draft with a name of its own.
      const name = `A draft to throw away ${Date.now()}`;
      await copyScenario(page, name);
      await askAbout(page, 'writer', name, 'Throw away the draft');
    },
  },
  '/review': {
    'with six that wait': async (page) => {
      await openQueue(page);
      await page.getByRole('heading', { name: '6 visits to review' }).waitFor();
    },
    everything: async (page) => {
      await openQueue(page, undefined, '/review?show=all');
      await page.getByText('Rohit More').waitFor();
    },
    'with nothing in it': async (page) => {
      await openQueue(page, []);
      await page.getByText('Nobody is waiting for you').waitFor();
    },
  },
  '/review/group': {
    'with one that is ready': async (page) => {
      await openQueue(page, undefined, '/review/group');
      await page.getByRole('heading', { name: '1 visit can be marked' }).waitFor();
    },
    'with nothing in it': async (page) => {
      await openQueue(page, [], '/review/group');
      await page.getByText('No visit can be marked together now').waitFor();
    },
  },
  '/review/[id]': {
    'with something unsafe': async (page) => {
      await openReview(page);
      await page.getByText('Look at turn 3 first.').waitFor();
    },
    'writing a comment': async (page) => {
      await openReview(page);
      await page.getByRole('button', { name: 'Add a comment here' }).click();
      await page.getByRole('button', { name: 'Add it' }).click();
      await page.getByRole('dialog').getByRole('alert').waitFor();
    },
    'scoring first': async (page) => {
      await openReview(page, NEEDS_SCORES);
      await page.getByText('Three goals still to score').waitFor();
      await page.getByRole('group', { name: 'Asks before acting' }).getByLabel('Not shown').check();
      await page.getByText('Two goals still to score').waitFor();
    },
    'after the own scores, with a changed result': async (page) => {
      await openReview(page, SCORED);
      await page.getByText('You see it differently.').first().waitFor();
    },
    'changing a result': async (page) => {
      await openReview(page);
      await page.getByRole('button', { name: 'Change the result of “Asks before acting”' }).click();
      await page.getByRole('radio', { name: 'Shown', exact: true }).check();
      await page.getByLabel('Turns that show it').fill('2, 40');
      await page.getByRole('button', { name: 'Change to Shown' }).click();
      await page.getByText('This visit has no such turn.').waitFor();
    },
    'at the end of a review': async (page) => {
      await openReview(page);
      await page.getByRole('button', { name: 'Mark as reviewed' }).click();
      await page.getByRole('checkbox', { name: 'Asks before acting' }).check();
      await page.getByLabel('A note for Asha').fill('Lovely patience at turn 6.');
    },
    'that is reviewed': async (page) => {
      await openReview(page, REVIEWED);
      await page.getByText('Reviewed by Kavita Deshmukh').waitFor();
    },
    'that stopped': async (page) => {
      await openReview(page, STOPPED);
      await page.getByText('This visit stopped before its end.').waitFor();
    },
  },
  '/try': {
    'as a trainer': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/try');
      await page
        .getByRole('button', { name: /^Go in: / })
        .first()
        .waitFor();
    },
    'in a language that is not ready': async (page) => {
      await signIn(page, 'trainer');
      await page.route('**/api/v1/scenarios/*/versions/*', async (route) => {
        const real = await (await route.fetch()).json();
        await route.fulfill({ json: { ...real, content: { ...real.content, text: { en: real.content.text.en } } } });
      });
      await page.goto('/try');
      await page.getByLabel('Language of the visit').selectOption('Marathi');
      await page
        .getByRole('button', { name: /^Go in: / })
        .first()
        .click();
      await page.getByText(/is not ready in Marathi/).waitFor();
    },
    'with nothing in it': async (page) => {
      await signIn(page, 'anyReviewer');
      await page.route('**/api/v1/scenarios?**', (route) => route.fulfill({ json: { items: [] } }));
      await page.goto('/try');
      await page.getByText('There is no scenario to try yet.').waitFor();
    },
  },
  '/reviews': {
    'with one that waits': async (page) => {
      const name = `Waits ${Date.now()}`;
      await copyScenario(page, name);
      await sendForReview(page);
      await signIn(page, 'anyReviewer');
      await page.goto('/reviews');
      await page.getByRole('link', { name: `Decide on ${name}` }).waitFor();
      await page
        .getByRole('gridcell', { name: /^Writer/ })
        .first()
        .waitFor();
    },
    'with nothing in it': async (page) => {
      await signIn(page, 'anyReviewer');
      await page.route('**/api/v1/scenarios?**', (route) => route.fulfill({ json: { items: [] } }));
      await page.goto('/reviews');
      await page.getByText('Nothing is waiting for you.').waitFor();
    },
    'as a trainer, who may not': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/reviews');
      await page.getByText('This page belongs to content reviewers').waitFor();
    },
  },
  '/reviews/[id]/[n]': {
    'ready to approve': async (page) => {
      await copyScenario(page, 'One to decide on');
      const address = await sendForReview(page, 'Please check the ending.');
      await signIn(page, 'anyReviewer');
      await readyToApprove(page, address);
    },
    'with everything still to say': async (page) => {
      await copyScenario(page, 'One with nothing ticked');
      const address = await sendForReview(page);
      await signIn(page, 'anyReviewer');
      await page.goto(address);
      await page.getByRole('button', { name: 'Approve version 1' }).click();
      await page.getByText('Tick all four, or send it back and say why.').waitFor();
    },
  },
  '/scenarios/[id]/versions/[n]': {
    'ready to publish': (page) => openApproved(page, 'One to publish'),
    'of a live version': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios/0193f2a0-6666-7abc-8def-012345678900/versions/1');
      await page.getByText('Version 1 is published. You can set it now.').waitFor();
    },
  },
  '/scenarios/[id]/versions/[n]/people': {
    'before it is sent': async (page) => {
      await copyScenario(page, 'A draft to send');
      await page.getByRole('button', { name: 'Send for review' }).click();
      await page.getByRole('dialog').waitFor();
    },
    'of a draft': async (page) => {
      await copyScenario(page, 'A draft with people');
      await page.getByLabel('What Mr. Joshi lets slip').waitFor();
    },
    'of a live version, which nobody can change': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios');
      await page.getByRole('link', { name: 'Open Mr. Joshi doesn’t want a bath' }).click();
      await page.getByText('Version 1 is live and cannot be changed.').waitFor();
      await page.getByLabel('What Mr. Joshi lets slip').waitFor();
    },
    'of an empty scenario': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios');
      await page.getByRole('button', { name: 'New scenario' }).click();
      await page.getByLabel('What is it called?').fill('An empty one');
      await page.getByRole('button', { name: 'Make the draft' }).click();
      await page.getByRole('button', { name: 'Add a person' }).click();
      await page.getByRole('button', { name: 'Add a fact' }).click();
      await page.getByRole('group', { name: 'Is it a secret?' }).waitFor();
    },
  },
  '/scenarios/[id]/versions/[n]/words': {
    'of a draft': async (page) => {
      await copyScenario(page, 'A draft with words');
      await page.getByRole('link', { name: 'Words', exact: true }).click();
      await page.getByRole('row', { name: /^Refusing/ }).waitFor();
    },
    'of a live version, which nobody can change': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/scenarios');
      await page.getByRole('link', { name: 'Open Mr. Joshi doesn’t want a bath' }).click();
      await page.getByRole('link', { name: 'Words', exact: true }).click();
      await page.getByRole('row', { name: /^Refusing/ }).waitFor();
    },
  },
  '/scenarios/[id]/versions/[n]/goals': {
    'of a draft': async (page) => {
      await copyScenario(page, 'A draft with goals');
      await page.getByRole('link', { name: 'Goals', exact: true }).click();
      await page.getByText('Judged by: rules, not AI').waitFor();
    },
    'adding one': async (page) => {
      await copyScenario(page, 'A draft with one more goal');
      await page.getByRole('link', { name: 'Goals', exact: true }).click();
      await page.getByRole('button', { name: 'Add a goal' }).click();
      await page.getByRole('dialog', { name: 'Add a goal' }).waitFor();
    },
  },
  '/scenarios/[id]/versions/[n]/check': {
    'nothing broken': async (page) => {
      await copyScenario(page, 'A draft to check');
      await page.getByRole('link', { name: 'Check', exact: true }).click();
      await page.getByText('Nothing is broken.').waitFor();
    },
    'with something to mend': async (page) => {
      await copyScenario(page, 'A draft with a fault');
      await page.getByRole('link', { name: 'Goals', exact: true }).click();
      await untickAll(page);
      await page.getByRole('link', { name: 'Check', exact: true }).click();
      await page.getByText('1 thing stops this from being published').waitFor();
      await page.getByText('Walked all').waitFor();
    },
  },
  '/centre/coverage': {
    'as a manager': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/coverage');
      await page.getByText('Asks before acting').waitFor();
      await page.getByRole('table').waitFor();
    },
    'as a reviewer, who only reads': async (page) => {
      await signIn(page, 'reviewer');
      await page.goto('/centre/coverage');
      await page.getByText('Asks before acting').waitFor();
      await page.getByRole('table').waitFor();
    },
    'changing a goal': async (page) => {
      await signIn(page, 'anyManager');
      await page.goto('/centre/coverage');
      await page.getByRole('button', { name: 'Change “Asks before acting”' }).click();
      await page.getByRole('dialog', { name: 'Change a goal' }).waitFor();
    },
  },
};
