/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { LIMITS, maxRequestBytes } from '../limits.ts';
import { Activate, OneTimeCode, Secret } from './account.ts';
import { ClassCode, UpdateAssignment } from './assignments.ts';
import { InvitePeople, UpdateCentre } from './centres.ts';
import { pageOf, Ref, words } from './common.ts';
import { SHAPES } from './index.ts';
import { AttemptElsewhere, StartAttempt } from './practice.ts';
import { CompleteContent, SaveVersion } from './scenario.ts';
import { TurnEvents } from './streams.ts';

const CONTRACT = readFileSync(new URL('../../../../docs/03-api-contract.md', import.meta.url), 'utf8');

const id = '0193f2a0-1111-7abc-8def-0123456789ab';
const at = '2026-12-23T13:34:00.000Z';
const kavita = { id, name: 'Kavita Deshmukh' };
const settings = {
  language: 'mr',
  sceneLevel: 'auto',
  motion: 'full',
  sound: true,
  autoSend: true,
  voiceTips: false,
  copilotSpeed: 'show_me',
};
const me = {
  id,
  name: 'आशा पवार',
  kind: 'person',
  memberships: [{ id, centre: 'Shakti Training Centre', roles: ['trainee'] }],
  settings,
  allowed: ['me.get'],
  needsConsent: ['voice'],
  antiForgery: 'x',
  unread: 0,
};
const assignmentSettings = {
  batchId: id,
  mode: 'independent',
  languages: ['hi', 'hi-Latn'],
  inputs: 'both',
  due: at,
  limit: 3,
  camera: 'off',
  supervised: false,
  hints: false,
  exceptions: [{ traineeId: id, limit: 4 }],
};
const content = {
  meta: { topics: ['dementia'], safetyCritical: false },
  criteria: [{ id, kind: 'official' }],
  characters: [{ id: 'joshi', age: 78, languages: ['hi', 'mr'] }],
  facts: [{ id: 'fear_of_falling', visibility: 'hidden', guardTerms: { hi: ['गिर'], mr: ['पडलो'] } }],
  vars: [{ id: 'trust', start: 4 }],
  stages: [{ id: 'refusing', cue: 'looks_away', nudge: { afterMs: 9000, cue: 'grips_towel' } }],
  events: [{ id: 'asked_permission', group: 'good', own: false }],
  rules: [
    {
      id: 'g4',
      on: 'asked_permission',
      when: [{ var: 'trust', atMost: 5 }],
      do: [{ add: 'trust', by: 1, ceiling: 6 }],
    },
  ],
  endings: [
    { id: 'agreed', kind: 'good', main: true },
    { id: 'refused', kind: 'poor', main: false },
  ],
  rubric: [{ criterionId: id, judgedBy: 'rule', shownBy: ['asked_permission'] }],
  perception: [{ event: 'asked_permission', feels: 'words_slow_down' }],
  hints: [],
  text: {
    en: { title: 'Mr. Joshi doesn’t want a bath', stages: { refusing: { fallback: ['No, no.'] } } },
    mr: { stages: { refusing: { fallback: ['नाही, नाही. मला नको आंघोळ.'] } } },
  },
};
const turnView = {
  turnId: id,
  n: 5,
  at,
  text: 'दादाजी, क्या मैं बैठ सकती हूँ?',
  cue: 'looks_up',
  reply: { text: 'हम्म… बैठो।', language: 'hi' },
};
const attempt = {
  id,
  kind: 'assigned',
  mode: 'guided',
  status: 'active',
  n: 5,
  language: 'hi',
  mood: 3,
  cue: 'looks_up',
  spokenTurns: 5,
  turns: [turnView],
};
const debrief = {
  status: 'ready',
  version: 1,
  wentWell: ['You asked first'],
  points: [{ id, turn: 5, quote: 'Chaliye', why: 'An order', better: 'क्या हम चलें?' }],
  safety: [],
  criteria: [
    {
      criterionId: id,
      text: 'Asks before acting',
      result: 'partly_shown',
      source: 'ai',
      evidence: [{ turn: 2, quote: 'kya main' }],
      certainty: 'clear',
      official: true,
    },
  ],
  pathNotTaken: {
    moments: [{ turn: 5, did: 'commanded', better: 'asked_permission', trustBefore: 4, trustAfter: 2, trustCould: 5 }],
  },
  tips: [],
  disagreements: [{ id, about: { criterionId: id }, note: 'मी आधी विचारलं होतं.' }],
  trainerNotes: [],
};
const screen = {
  page: '/assignments/new',
  controls: [
    {
      id: 'assignment.create.dueDate',
      label: 'Due date',
      kind: 'date',
      risk: 'change',
      state: { disabled: false },
      describe: 'Chooses the last day',
    },
  ],
  text: 'Set a visit',
  language: 'en',
};

/** For each shape: one good example, and what turns it into a bad one. */
const EXAMPLES: Record<keyof typeof SHAPES, [good: object, bad: object]> = {
  Text: [{ en: 'Bath', hi: 'स्नान', mr: 'आंघोळ' }, { en: undefined }],
  Session: [me, { kind: 'robot' }],
  Me: [me, { memberships: [{ id, centre: 'Shakti', roles: [] }] }],
  Settings: [settings, { language: 'Hindi' }],
  Consent: [{ purpose: 'voice', wordingVersion: 1, text: 'आवाज़', given: at }, { purpose: 'cookies' }],
  Centre: [
    {
      id,
      rev: 0,
      name: 'शक्ती केंद्र',
      code: 'SHAKTI',
      languages: ['en', 'mr'],
      keepMonths: 12,
      trainersPublishDirectly: false,
      independentLimit: 3,
    },
    { keepMonths: 25 },
  ],
  Person: [
    { id, rev: 1, name: 'आशा', login: 'SHAKTI-0417', roles: ['trainee'], batches: [], status: 'active' },
    { roles: ['operator'] },
  ],
  Batch: [
    {
      id,
      rev: 1,
      name: 'Batch 3',
      framework: { id, code: 'HSS/Q6002', version: '2.0' },
      trainers: [kavita],
      memberCount: 25,
      status: 'active',
    },
    { memberCount: -1 },
  ],
  Grant: [{ id, kind: 'assessor', person: kavita, scope: { attemptIds: [id] }, until: at }, { scope: {} }],
  Framework: [
    {
      id,
      code: 'HSS/Q6002',
      version: '2.0',
      sourceUrl: 'https://example.org/q6002.pdf',
      checkedOn: '2026-12-23',
      units: [{ id, title: 'Unit', criteria: [{ id, text: 'Example' }] }],
    },
    { sourceUrl: 'javascript:alert(1)' },
  ],
  Goal: [
    {
      id,
      rev: 1,
      text: { en: 'Asks first', mr: 'आधी विचारतो' },
      criterionIds: [id],
      active: true,
      addedByCentre: true,
    },
    { addedByCentre: false },
  ],
  Scenario: [
    {
      id,
      title: { en: 'Bath' },
      author: kavita,
      safetyCritical: false,
      versions: [{ n: 1, status: 'published', updated: at }],
      live: 1,
    },
    { versions: [{ n: 0, status: 'published', updated: at }] },
  ],
  Version: [
    {
      id,
      scenarioId: id,
      n: 1,
      rev: 1,
      status: 'draft',
      content,
      findings: [],
      decisions: [],
      languages: [{ language: 'mr', approved: false }],
    },
    { status: 'removed' },
  ],
  CheckReport: [
    {
      ok: false,
      findings: [{ code: 'CHK-04', level: 'error', place: 'g1', message: 'Two rules', path: ['greeted'] }],
      size: 736,
      ignored: [],
      ms: 15.2,
      engine: '1',
    },
    { findings: [{ code: 'CHK-20', level: 'error', place: 'g1', message: 'x' }] },
  ],
  DraftRun: [{ id, status: 'waiting', round: 1, findings: [] }, { round: 5 }],
  LibraryItem: [
    { scenarioId: id, title: 'स्नान', briefing: 'x', languages: ['hi'], open: true, myBest: 'good' },
    { myBest: 'best' },
  ],
  AssignmentSettings: [assignmentSettings, { limit: 21 }],
  Assignment: [
    { ...assignmentSettings, id, rev: 1, status: 'open', title: 'Bath', version: 2, attemptsLeft: 2 },
    { status: 'late' },
  ],
  AttemptStart: [
    {
      ...attempt,
      deviceKey: 'k',
      deviceNo: 1,
      briefing: 'x',
      opening: { text: 'कौन है?', cue: 'looks_up' },
      scene: { room: 'bedroom', figures: ['older_man_sweater'] },
    },
    { deviceNo: 0 },
  ],
  AttemptView: [attempt, { mood: 6 }],
  AttemptSummary: [
    {
      id,
      kind: 'free',
      title: 'Bath',
      status: 'completed',
      started: at,
      garland: ['bloom', 'knot'],
      reviewed: false,
      shared: false,
    },
    { garland: ['rose'] },
  ],
  TurnInput: [
    {
      turnId: id,
      n: 4,
      input: 'voice',
      heard: 'Dadaji, kya main aapke paas bait sakti hoon?',
      text: 'Dadaji, kya main aapke paas baith sakti hoon?',
      body: [{ event: 'came_to_level', source: 'camera' }],
      voice: { ms: 3900, pauses: [600], wordsPerMinute: 131, overlaps: 0 },
    },
    { text: undefined, input: undefined, body: undefined },
  ],
  TurnView: [turnView, { n: 0 }],
  Debrief: [debrief, { points: Array(4).fill(debrief.points[0]) }],
  QueueItem: [
    { attemptId: id, trainee: kavita, scenario: 'Bath', flags: ['safety'], scoresFirst: false, waitingSince: at },
    { flags: ['late'] },
  ],
  Evidence: [
    {
      ...debrief,
      turns: [turnView],
      overrides: [
        { id, criterionId: id, ai: 'partly_shown', trainer: 'shown', reason: 'x', evidence: [2, 4], by: kavita, at },
      ],
      comments: [],
      signalCount: 0,
      versions: { scenario: 2, engine: '1' },
    },
    { signalCount: undefined },
  ],
  Signal: [{ id, kind: 'pasted', count: 1, note: 'मी टाइप केलं' }, { kind: 'cheated' }],
  CopilotScreen: [screen, { controls: Array(151).fill(screen.controls[0]) }],
  CopilotRun: [{ id, request: 'x', status: 'done', steps: [{ n: 1, did: 'x', result: 'x' }] }, { status: 'lost' }],
  Notification: [{ id, kind: 'reviewed', text: 'x', link: '/visit/1/after', at, read: false }, { link: 'https://x.y' }],
  AuditEntry: [
    {
      id,
      at,
      actor: kavita,
      byCopilot: false,
      action: 'versions.publish',
      target: { kind: 'version', id },
      after: { n: 2 },
    },
    { byCopilot: 'no' },
  ],
};

describe.each(Object.entries(EXAMPLES))('%s', (name, [good, bad]) => {
  const shape = SHAPES[name as keyof typeof SHAPES];
  test('takes a good example and changes nothing in it', () => expect(shape.parse(good)).toEqual(good));
  test('refuses a bad one', () => expect(shape.safeParse({ ...good, ...bad }).success).toBe(false));
  test('refuses a field with a typing mistake', () =>
    expect(shape.safeParse({ ...good, mistyped: 'x' }).success).toBe(false));
});

describe('the contract, section 3', () => {
  const rows = [...CONTRACT.matchAll(/^\| \*\*([A-Z]\w+)\*\* \| (.*) \|$/gm)].map((m) => [m[1] ?? '', m[2] ?? '']);
  test('names exactly these shapes', () => expect(rows.map(([n]) => n).sort()).toEqual(Object.keys(SHAPES).sort()));
  test.each(rows)('%s has every field named there', (name, description) => {
    const shape = SHAPES[name as keyof typeof SHAPES];
    const written = JSON.stringify(z.toJSONSchema(shape, { io: 'input' }));
    const named = [...(description ?? '').matchAll(/`(\w+)`/g)].map((m) => m[1]);
    expect(named.filter((field) => !written.includes(`"${field}"`))).toEqual([]);
  });
});

describe('lengths', () => {
  test('count what a person sees, so Marathi has the same room as English', () => {
    const letter = 'स्त्री'; // 6 code units, fewer characters
    const seen = [...new Intl.Segmenter().segment(letter)].length;
    expect(seen).toBeLessThan(letter.length);
    expect(words(seen).safeParse(letter).success).toBe(true);
    expect(words(seen - 1).safeParse(letter).success).toBe(false);
  });
  test('a turn takes 2,000 characters and not one more', () => {
    const turn = (n: number) => ({ turnId: id, n: 0, input: 'text', text: 'कि'.repeat(n) });
    expect(SHAPES.TurnInput.safeParse(turn(LIMITS.turnText)).success).toBe(true);
    expect(SHAPES.TurnInput.safeParse(turn(LIMITS.turnText + 1)).success).toBe(false);
  });
  test('spaces alone are not words', () => expect(words(10).safeParse('  \n').success).toBe(false));
  test('requests are 100 KB, with the exceptions', () => {
    expect(
      ['me.update', 'versions.save', 'copilot.step', 'speech.toText', 'attempts.photo'].map(maxRequestBytes),
    ).toEqual([102_400, 1_048_576, 524_288, 2_097_152, 61_440]);
  });
});

describe('codes and secrets', () => {
  test('a one-time code may be typed with spaces and small letters', () =>
    expect(OneTimeCode.parse(' k7m 42q')).toBe('K7M42Q'));
  test.each(['K7M42', 'K7M42QX', 'O7M42Q', '07M42Q', 'I7M42Q', '17M42Q'])('refuses the code %s', (code) =>
    expect(OneTimeCode.safeParse(code).success).toBe(false),
  );
  test('a class code may be typed with its space', () => expect(ClassCode.parse('482 915')).toBe('482915'));
  test.each(['123456', 'ten letters', 'दहाअक्षरेतरीहवीतइथे'])('takes the secret %s', (s) =>
    expect(Secret.safeParse(s).success).toBe(true),
  );
  test.each(['12345', '1234567', 'short', 'x'.repeat(129)])('refuses the secret %s', (s) =>
    expect(Secret.safeParse(s).success).toBe(false),
  );
  test('a wrong secret is never repeated in the error', () => {
    const wrong = Activate.safeParse({
      login: 'SHAKTI-0417',
      code: 'K7M42Q',
      newSecret: '98765',
      adultConfirmed: true,
    });
    expect(wrong.success).toBe(false);
    expect(JSON.stringify(wrong.error)).not.toContain('98765');
  });
});

describe('what goes together', () => {
  test('an attempt starts from exactly one thing', () => {
    const start = (more: object) => StartAttempt.safeParse({ id, kind: 'free', language: 'hi', ...more }).success;
    expect(start({ scenarioId: id })).toBe(true);
    expect(start({})).toBe(false);
    expect(start({ scenarioId: id, versionId: id })).toBe(false);
    expect(start({ scenarioId: id, kind: 'branch' })).toBe(false);
  });
  test('a movement needs no words', () =>
    expect(
      SHAPES.TurnInput.safeParse({ turnId: id, n: 0, body: [{ event: 'gave_space', source: 'key' }] }).success,
    ).toBe(true));
  test('staff are invited by email, at most 60 people at once', () => {
    const one = { id, name: 'Neha', roles: ['reviewer'] };
    expect(InvitePeople.safeParse({ people: [one] }).success).toBe(false);
    expect(InvitePeople.safeParse({ people: [{ ...one, email: 'neha@example.org' }] }).success).toBe(true);
    expect(InvitePeople.safeParse({ people: Array(61).fill({ id, name: 'A', roles: ['trainee'] }) }).success).toBe(
      false,
    );
  });
  test('null removes a value only where that means something', () => {
    expect(UpdateAssignment.safeParse({ rev: 1, limit: null }).success).toBe(true);
    expect(UpdateAssignment.safeParse({ rev: 1, due: null }).success).toBe(false);
    expect(UpdateCentre.safeParse({ rev: 1, name: null }).success).toBe(false);
    expect(UpdateCentre.safeParse({ name: 'x' }).success).toBe(false);
  });
  test('a draft may be unfinished; a scenario for review may not', () => {
    const unfinished = { ...content, endings: [], rubric: [] };
    expect(SaveVersion.safeParse({ rev: 1, content: unfinished }).success).toBe(true);
    expect(CompleteContent.safeParse(unfinished).success).toBe(false);
    expect(CompleteContent.safeParse(content).success).toBe(true);
  });
  test('a list has at most 10 hidden facts', () => {
    const facts = Array.from({ length: 11 }, (_, i) => ({ id: `f${i}`, visibility: 'hidden', guardTerms: {} }));
    expect(SaveVersion.safeParse({ rev: 1, content: { ...content, facts } }).success).toBe(false);
  });
  test('INV-07 another device gets four fields and no conversation', () =>
    expect(Object.keys(AttemptElsewhere.shape)).toEqual(['id', 'title', 'startedAt', 'elsewhere']));
  test('a page of anything', () => {
    expect(pageOf(Ref).safeParse({ items: [kavita], next: 'c' }).success).toBe(true);
    expect(pageOf(Ref).safeParse({ items: [kavita] }).success).toBe(true);
    expect(pageOf(Ref).safeParse({ items: [{}] }).success).toBe(false);
  });
  test('the reply event of a turn', () =>
    expect(TurnEvents.reply.safeParse({ turn: turnView, ended: null }).success).toBe(true));
});
