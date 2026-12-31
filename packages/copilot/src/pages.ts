// The Copilot's map: every page it may open, and what the page is for (SDD 14.2). Not here: the pages for signing in, the
// PIN and the devices, the page with sign-in cards, and a visit. There it is away, and is shown nothing.

export const PAGES = {
  '/welcome': 'Choosing the language of the app.',
  '/welcome/privacy': 'What CareSim keeps, and who helps.',
  '/visits': 'For trainees. The visits that wait for them.',
  '/visits/[id]': 'For trainees. What to know before one visit that was set. Only the person goes in.',
  '/practise': 'For trainees. Visits to practise on their own.',
  '/practise/[id]': 'For trainees. What to know before one visit on their own. Only the person goes in.',
  '/messages': 'What happened since this person was last here.',
  '/me': 'Language, day or evening, sound, movement and the centre of this person.',
  '/assignments': 'For trainers. The visits that were set: open, drafts and closed, and how many are done.',
  '/assignments/new': 'For trainers. Setting a visit: which one, for whom, until when, and in which languages.',
  '/assignments/[id]':
    'For trainers. One visit that was set: where everybody is, more time, closing it, opening it again.',
  '/batches': 'For trainers. Leads on to one of their batches.',
  '/batches/[id]': 'For trainers. The people of one batch.',
  '/centre/people': 'For managers. Everybody in the centre, what they do, and moving a trainee to another batch.',
  '/centre/people/invite': 'For managers. Inviting trainees or staff.',
  '/centre/batches': 'For managers. All batches, making one, its trainers and its course.',
  '/centre/activity': 'For managers. Who changed what, and when.',
  '/centre/settings': 'For managers. The name, the languages and the rules of the centre.',
} as const satisfies Record<`/${string}`, string>;

/** Pages where it is away. A test fails for a page that is in neither list. */
export const AWAY = [
  ...['/', '/sign-in', '/activate', '/me/security', '/centre/people/invite/cards'],
  ...['/visit/[id]', '/visit/[id]/stop', '/visit/[id]/after'],
] as const;

const patterns = Object.keys(PAGES).map((page) => new RegExp(`^${page.replaceAll(/\[\w+\]/g, String.raw`[\w-]+`)}$`));
/** Whether it may open this address, or see the page there. Nothing outside the app, and nothing behind a "?". */
export const isOpen = (path: string): boolean =>
  !AWAY.some((page) => page === path) && patterns.some((one) => one.test(path));
