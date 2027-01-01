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
  '/review': 'For trainers. The finished visits that wait for a review, and those that are reviewed.',
  '/review/[id]':
    'For trainers. One finished visit: what was said, the result of each goal, and comments. Only a person decides.',
  '/review/group': 'For trainers. Marking several visits as reviewed that need no decision. Only a person marks them.',
  '/assignments': 'For trainers. The visits that were set: open, drafts and closed, and how many are done.',
  '/assignments/new': 'For trainers. Setting a visit: which one, for whom, until when, and in which languages.',
  '/assignments/[id]':
    'For trainers. One visit that was set: where everybody is, more time, closing it, opening it again.',
  '/batches': 'For trainers. Leads on to one of their batches.',
  '/batches/[id]':
    'For trainers and managers. One batch: how many visits wait and are reviewed, which goals are often missed, and its people.',
  '/try': 'For trainers and reviewers. Trying a visit as a trainee would. Only the person goes in.',
  '/centre/people': 'For managers. Everybody in the centre, what they do, and moving a trainee to another batch.',
  '/centre/people/invite': 'For managers. Inviting trainees or staff.',
  '/centre/batches': 'For managers. All batches, making one, its trainers and its course.',
  '/centre/coverage':
    'For trainers, reviewers and managers. What the course asks, which visits can show it, and the goals of the centre.',
  '/centre/activity': 'For managers. Who changed what, and when.',
  '/reviews': 'For content reviewers. The versions that wait for their decision.',
  '/reviews/[id]/[n]':
    'For content reviewers. One version: what changed, what the checker says, trying it, and the decision. Only a person decides.',
  '/scenarios':
    'For trainers, reviewers and managers. All scenarios: drafts, those in review and those published, and making one.',
  '/scenarios/[id]/versions/[n]':
    'One version of a scenario: who approved it, what changed in it, and publishing it. Only a person publishes.',
  '/scenarios/[id]/versions/[n]/people': 'One version of a scenario: who is in it, and what they know.',
  '/scenarios/[id]/versions/[n]/words': 'One version of a scenario: its words in each language.',
  '/scenarios/[id]/versions/[n]/check':
    'One version of a scenario: what the checker finds in it, what stops it from being published, and how it happens.',
  '/scenarios/[id]/versions/[n]/goals': 'One version of a scenario: its goals, and what shows each of them.',
  '/centre/settings': 'For managers. The name, the languages and the rules of the centre.',
} as const satisfies Record<`/${string}`, string>;

/** Pages where it is away. A test fails for a page that is in neither list. */
export const AWAY = [
  ...['/', '/look-around', '/sign-in', '/activate', '/me/security', '/centre/people/invite/cards'],
  ...['/visit/[id]', '/visit/[id]/stop', '/visit/[id]/after', '/visit/[id]/after/path'],
] as const;

const patterns = Object.keys(PAGES).map((page) => new RegExp(`^${page.replaceAll(/\[\w+\]/g, String.raw`[\w-]+`)}$`));
/** Whether it may open this address, or see the page there. Nothing outside the app, and nothing behind a "?". */
export const isOpen = (path: string): boolean =>
  !AWAY.some((page) => page === path) && patterns.some((one) => one.test(path));
