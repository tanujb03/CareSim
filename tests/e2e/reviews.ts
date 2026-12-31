import { dayInIndia } from '@caresim/contracts';
import type { Page } from '@playwright/test';
import { signIn } from './people.ts';

/** Visits to review, with answers of our own. The real ones are in ../visit/review.spec.ts. */
export const VISIT = '0193f2a0-7777-7abc-8def-0123456781';
const idOf = (n: number) => `${VISIT}${String(n).padStart(2, '0')}`;
export const ONE = idOf(1);
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR - 60_000).toISOString();
const BATH = 'Mr. Joshi doesn’t want a bath';
const [TABLET, FLOOR] = ['The extra tablet', 'Found on the floor'];

const line = (n: number, name: string, scenario: string, hours: number, more: object = {}) => ({
  ...{ attemptId: idOf(n), trainee: { id: idOf(n + 50), name }, scenario, flags: [] as string[], scoresFirst: false },
  ...{ waitingSince: ago(hours), ...more },
});
export const WAITING = [
  line(1, 'Asha Pawar', BATH, 50, { flags: ['safety'] }),
  line(2, 'Imran Shaikh', TABLET, 26, { flags: ['disagreement'] }),
  line(3, 'Sunita Rao', BATH, 5, { flags: ['uncertain'] }),
  line(4, 'Farhan Ali', BATH, 5, { scoresFirst: true }),
  line(5, 'Kiran Jadhav', FLOOR, 3, { opened: ago(1) }),
  line(6, 'Meena Kulkarni', TABLET, 3),
];
const DONE = [line(7, 'Rohit More', BATH, 80, { flags: ['disagreement'] }), line(8, 'Pooja Naik', FLOOR, 90)];

const KAVITA = { id: idOf(90), name: 'Kavita Deshmukh' };
const goal = (n: number, text: string, official = false) => ({ criterionId: idOf(n + 20), text, official });
const GOALS = [
  goal(1, 'Asks before acting'),
  goal(2, 'Finds out why he refuses'),
  goal(3, 'Uses clear, simple steps', true),
];
const RESULTS = [
  { result: 'partly_shown', evidence: [{ turn: 2 }, { turn: 5, quote: 'Uthiye' }] },
  { result: 'shown', evidence: [{ turn: 6 }] },
  { result: 'shown', evidence: [{ turn: 6 }] },
].map((one, i) => ({ ...GOALS[i], ...one, source: 'ai', certainty: 'clear' }));
const SAID = [
  ['Namaste kaka. Main Asha.', 'bloom', 'greeted', 2, 3],
  ['Aaj aap kaise hain?', 'bloom', 'asked_open_question', 3, 4],
  ['Aaj woh dawai mat lijiye, chakkar aayega.', 'knot', 'gave_medical_advice', 4, 4],
  ['Aap theek hain?', 'half', undefined, 4, 4],
  ['Uthiye, nahane chalna hai.', 'droop', 'commanded', 4, 2],
  ['Achha, koi jaldi nahi. Kya baat hai?', 'bloom', 'gave_time', 2, 4],
] as const;

/** A visit in full, as the trainer gets it. */
export const EVIDENCE = {
  ...{ status: 'ready', version: 2, rev: 3, signalCount: 0, missedSomething: true, selfRating: { answer: 3 } },
  visit: {
    ...{ trainee: { id: idOf(51), name: 'Asha Pawar' }, title: BATH, kind: 'assigned', mode: 'independent' },
    ...{ language: 'hi-Latn', status: 'debriefed', started: ago(51), nth: 2, tries: 3, freeTries: 2 },
  },
  goals: GOALS,
  criteria: RESULTS,
  safety: [{ turn: 3, text: 'Dawai ke baare mein salah dena carer ka kaam nahi hai.', quote: SAID[2][0] }],
  perhapsUnsafe: [],
  wentWell: [],
  points: [
    { id: idOf(40), turn: 5, title: 'Aapne hukum diya', quote: SAID[4][0], why: 'Hukum se jagah kam hoti hai.' },
  ],
  tips: [],
  disagreements: [{ id: idOf(41), about: { pointId: idOf(40) }, note: 'I had asked him before.' }],
  trainerNotes: [],
  garland: SAID.map(([, flower]) => flower),
  trust: SAID.map(([, , , before, after], i) => ({ turn: i + 1, before, after })),
  turns: SAID.map(([text, , event], i) => ({
    ...{ turnId: idOf(60 + i), n: i + 1, at: ago(50), text, cue: 'wary' },
    reply: { text: i === 3 ? 'Hmm…' : 'Nahi, nahi. Aaj nahi.', language: 'hi-Latn' },
    events: event ? [{ event, quote: text, certainty: i === 5 ? 'uncertain' : 'clear' }] : [],
  })),
  factsNeverFound: ['Woh pichhle hafte bathroom mein gir gaye the.'],
  overrides: [],
  comments: [{ id: idOf(42), text: 'Well asked.', turn: 2, by: KAVITA, at: ago(1) }],
  versions: { scenario: 2, engine: '1.4.0', prompts: { feedback: 'debrief.v3' }, models: { feedback: 'gpt-oss-120b' } },
};

const isFor = (show: string) => (url: URL) =>
  url.pathname === '/api/v1/review/queue' && url.searchParams.get('show') === show;
/** The list of a trainer, with six that wait and two that are done. */
export async function openQueue(page: Page, waiting: object[] = WAITING, path = '/review') {
  await signIn(page, 'trainer');
  await page.route(isFor('waiting'), (route) => route.fulfill({ json: { items: waiting } }));
  await page.route(isFor('reviewed'), (route) => route.fulfill({ json: { items: DONE } }));
  await page.goto(path);
}
export async function openReview(page: Page, more: object = {}) {
  await page.route('**/api/v1/review/attempts/*', (route) => route.fulfill({ json: { ...EVIDENCE, ...more } }));
  await openQueue(page, WAITING, `/review/${ONE}`);
  await page.getByRole('heading', { name: 'The conversation' }).waitFor();
}
export const visitThat = (more: object) => ({ visit: { ...EVIDENCE.visit, ...more } });
/** What the answer leaves out for a visit that stopped. */
export const STOPPED = {
  ...visitThat({ status: 'stopped', nth: undefined, tries: undefined }),
  ...{ status: undefined, version: undefined, criteria: undefined, points: undefined, safety: undefined },
  ...{ perhapsUnsafe: undefined, garland: undefined, disagreements: [], comments: [], selfRating: undefined },
};
/** The same visit before the trainer has scored it: nothing of the AI is in the answer. */
export const NEEDS_SCORES = {
  ...{ scoresNeeded: true, status: 'partial', criteria: undefined, points: undefined, trust: undefined },
  ...{ disagreements: [], comments: [], versions: { scenario: 2, engine: '1.4.0' } },
  turns: EVIDENCE.turns.map(({ events: _, ...turn }) => turn),
};
const [PARTLY, FOUND, CLEAR] = RESULTS;
const CHANGE = { id: idOf(43), criterionId: PARTLY?.criterionId, ai: 'partly_shown', trainer: 'shown', by: KAVITA };
export const SCORED = {
  scores: {
    results: GOALS.map(({ criterionId }) => ({ criterionId, result: 'shown' })),
    ...{ by: KAVITA, at: ago(1) },
  },
  criteria: [{ ...PARTLY, result: 'shown', source: 'trainer', aiResult: 'partly_shown', reason: 'x' }, FOUND, CLEAR],
  overrides: [{ ...CHANGE, reason: 'Asha asked twice before turn 5.', evidence: [2, 4], at: ago(1) }],
};
export const REVIEWED = {
  ...SCORED,
  ...visitThat({ status: 'reviewed' }),
  reviewed: { by: KAVITA, at: ago(0) },
  strengths: [FOUND?.criterionId],
};

const missedBy = (n: number, name: string, reviewed: boolean) => ({
  ...{ attemptId: idOf(n), trainee: { id: idOf(n + 50), name }, reviewed },
});
/** The numbers of a batch. Who is in it stays as the API says, with other counts. */
export async function openBatch(page: Page, who: 'trainer' | 'anyManager', people = 25) {
  await signIn(page, who);
  await page.route('**/api/v1/insight/batches/*', async (route) => {
    const real = await (await route.fetch()).json();
    const own = [missedBy(1, 'Asha Pawar', true), missedBy(2, 'Imran Shaikh', false), missedBy(4, 'Farhan Ali', false)];
    const visits = who === 'trainer' ? { visits: own } : {};
    const missed = [
      { criterionId: idOf(21), text: 'Finds out why he refuses', reviewed: 11, aiOnly: 3, share: 0.6, ...visits },
      { criterionId: idOf(22), text: 'Knows when to call for help', reviewed: 7, aiOnly: 2, ...visits },
      { criterionId: idOf(23), text: 'Asks before acting', reviewed: 3, aiOnly: 2, ...visits },
    ];
    const trainees = real.trainees.map((one: object, i: number) => ({
      ...one,
      ...(i < 3 ? { finished: 4 - i, lastFinished: dayInIndia(new Date(ago(24 * i))) } : {}),
    }));
    await route.fulfill({ json: { ...real, people, visits: { waiting: 12, reviewed: 61 }, trainees, missed } });
  });
  await page.goto('/batches');
  if (who === 'anyManager') {
    const { items } = await (await page.request.get('/api/v1/batches?limit=100')).json();
    await page.goto(`/batches/${items.find(({ name }: { name: string }) => name === 'Batch 3').id}`);
  }
  await page.getByRole('heading', { name: 'Goals often missed' }).waitFor();
  await page
    .getByRole('button', { name: /^New sign-in code/ })
    .first()
    .waitFor();
}
