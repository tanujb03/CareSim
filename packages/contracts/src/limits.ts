// Every size limit, once. "New" ones were chosen on Day 0, see decisions B-10. The others name their section.
// SDD is docs/02-system-design.md, API is docs/03-api-contract.md.
// Lengths count characters as a person sees them, so Hindi and Marathi get the same room as English.

/**
 * One visible character can hide thousands of joined marks, so no text may be longer in code units than
 * this many times its limit. New, see decisions B-21.
 */
export const RAW_LENGTH_FACTOR = 4;

export const LIMITS = {
  // Lengths
  name: 100, // New. Names, titles and the search box
  goal: 300, // New. Centre goals, drafting goal and setting, refresher topic
  note: 1000, // New. Notes, reasons, comments, disagreements, Copilot request and answer
  courseTitle: 200, // New. Official unit titles
  courseText: 1000, // New. Official wording is never cut
  line: 500, // New. One line of a scenario
  longText: 2000, // New. Briefing, persona, one part of an outline
  turnText: 2000, // API 3, SDD 18
  email: 254, // New
  passwordMin: 10, // SDD 17.1
  passwordMax: 128, // New

  // Lists
  pageSize: 25, // API 1
  pageMax: 100, // API 1
  invite: 60, // API 4.2
  batchMembers: 60, // New. The same as one invitation
  batchTrainers: 10, // New
  recipients: 60, // New. Also exceptions
  languages: 10, // New
  units: 50, // New
  criteriaPerUnit: 100, // New
  grantAttempts: 50, // API 4.2
  groupReview: 30, // API 4.8
  strengths: 3, // API 4.8
  signals: 20, // API 4.6
  bodyEvents: 3, // API 3

  // A scenario
  scenarioCriteria: 8, // SDD 6
  characters: 2, // SDD 6
  hiddenFacts: 10, // SDD 6
  vars: 4, // SDD 6
  varMax: 10, // SDD 6
  stages: 12, // SDD 6
  events: 30, // SDD 6
  rules: 60, // SDD 6
  endingsMin: 2, // SDD 6
  endingsMax: 6, // SDD 6
  hints: 6, // SDD 6
  guardTerms: 20, // New. For each fact and language
  fallbackLines: 5, // New. For each moment and language
  answers: 150, // SDD 6
  answerLines: 5, // SDD 6. For each answer and language
  answerWords: 40, // New. Words of the trainee that call up one answer, in one language
  ruleParts: 10, // New. Conditions in a rule, and effects in a rule
  topics: 10, // New
  draftRounds: 4, // SDD 14.7

  // Numbers
  keepMonthsMin: 3, // API 3
  keepMonthsMax: 24, // API 3
  tries: 20, // New. For an independent visit
  voiceMs: 60_000, // API 4.10
  pauses: 100, // New
  wordsPerMinute: 600, // New
  overlaps: 100, // New
  signalCount: 1000, // New
  signalMs: 86_400_000, // New. 24 hours

  // What the Copilot is shown. The page shortens these before sending, so a long page never fails.
  controls: 150, // API 3
  pageText: 8000, // New
  controlLabel: 200, // New
  controlValue: 300, // New
} as const;

/** Largest request in bytes. */
const REQUEST_BYTES = {
  general: 100 * 1024, // New
  scenario: 1024 * 1024, // New
  copilot: 512 * 1024, // New
  audio: 2 * 1024 * 1024, // API 4.10
  photo: 60 * 1024, // API 4.6
} as const;

const LARGER: Readonly<Record<string, number>> = {
  'versions.save': REQUEST_BYTES.scenario,
  'copilot.start': REQUEST_BYTES.copilot, // Carries the same view of the page as a step
  'copilot.step': REQUEST_BYTES.copilot,
  'speech.toText': REQUEST_BYTES.audio,
  'attempts.photo': REQUEST_BYTES.photo,
};

export const maxRequestBytes = (routeId: string): number => LARGER[routeId] ?? REQUEST_BYTES.general;
