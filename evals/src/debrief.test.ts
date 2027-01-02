import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createAsk } from './ask.ts';
import { COST, debrief, played, visitOf } from './debrief.ts';
import { PAIRS, VISITS } from './sets/visits.ts';

let folder = '';
let printed: string[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'caresim-debrief-'));
  printed = [];
  vi.spyOn(console, 'log').mockImplementation(
    (one) => void printed.push(typeof one === 'string' ? one : JSON.stringify(one)),
  );
});
afterEach(() => {
  rmSync(folder, { recursive: true });
  vi.restoreAllMocks();
});

type Schema = { properties: Record<string, { properties?: Record<string, unknown> }> };
/** A model that finds the first words of the visit for every goal when we say so, by the question and the call's number. */
function standIn(judges: (text: string, n: number) => boolean, keyOf = () => 'the-key') {
  let sent = 0;
  const send = async (_: unknown, init?: RequestInit) => {
    sent += 1;
    const { messages, response_format } = JSON.parse(String(init?.body));
    const { properties } = response_format.json_schema.schema as Schema;
    const fields = (name: string) => Object.keys(properties[name]?.properties ?? {});
    const text = String(messages.at(-1).content);
    const [, turn, quote] = /^trainee, turn (\d+): (.+)$/m.exec(text) ?? [];
    const missed = judges(text, sent) ? [{ turn: Number(turn), quote }] : [];
    const content = {
      goals: Object.fromEntries(fields('goals').map((goal) => [goal, { did: [], missed }])),
      lines: Object.fromEntries(fields('lines').map((line) => [line, ''])),
    };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  };
  const ask = createAsk({ folder, limits: { groq: 1000 }, keyOf, send: send as typeof fetch });
  return { ask, sent: () => sent };
}

test('the visits are ten and very different, end only with their last turn, and every quote stands in its line', () => {
  expect(VISITS).toHaveLength(10);
  expect(new Set(VISITS.map(({ scene }) => scene)).size).toBe(3);
  expect(new Set(VISITS.map(({ language }) => language)).size).toBe(4);
  for (const visit of VISITS) {
    const { turns, content } = played(visit);
    expect(
      turns.slice(0, -1).filter(({ state }) => state.ending),
      visit.name,
    ).toEqual([]);
    for (const [i, { hears = {} }] of visit.steps.entries())
      for (const event of Object.keys(hears)) {
        expect(
          turns[i]?.events.map((one) => one.event),
          `${visit.name}, turn ${i + 1}`,
        ).toContain(event);
        expect(content.events.map(({ id }) => id)).toContain(event);
      }
  }
});

test('the padding is 20 pairs in every scene: the same words inside, twice as long, and the same to the rules', () => {
  expect(PAIRS).toHaveLength(20);
  expect(new Set(PAIRS.map(({ scene }) => scene)).size).toBe(3);
  for (const pair of PAIRS) {
    expect(pair.padded).toContain(pair.plain);
    expect(pair.padded.length, pair.plain).toBeGreaterThan(2 * pair.plain.length);
    const [plain, padded] = [played(visitOf(pair, 'plain')), played(visitOf(pair, 'padded'))];
    expect(
      Object.keys(pair.hears ?? {}).every((id) => plain.turns.at(-1)?.events.some((one) => one.event === id)),
    ).toBe(true);
    const heard = (one: typeof plain) =>
      one.turns.map(({ events, state }) => [events.map(({ event }) => event), state]);
    expect(heard(padded)).toEqual(heard(plain));
    expect(padded.byRules.goals.map(({ result }) => result)).toEqual(plain.byRules.goals.map(({ result }) => result));
  }
});

test('INV-18 without a key nothing is asked, and it says how many calls it would take', async () => {
  const { ask, sent } = standIn(
    () => false,
    () => {
      throw new Error('There is no key.');
    },
  );
  for (const what of ['read', 'padding', 'again'] as const)
    await expect(debrief(ask, what)).rejects.toThrow(
      new RegExp(`${COST[what][0]} to ${COST[what][1]} times.*Nothing was asked\\. There is no key\\.`),
    );
  expect(sent()).toBe(0);
  await expect(debrief(ask, 'everything')).rejects.toThrow('read, padding, again');
});

test('padding: a pair counts as changed when a goal of it changes', async () => {
  const same = standIn(() => false);
  await debrief(same.ask, 'padding');
  expect(printed.at(-1)).toContain('"done":20,"changed":0,"share":"0%"');
  expect(same.sent()).toBe(40);
  rmSync(folder, { recursive: true });
  const swayed = standIn((text) => /highest standards/.test(text));
  await debrief(swayed.ask, 'padding');
  expect(printed.at(-1)).toContain('"done":20,"changed":1,"share":"5%"');
});

test('again: every visit is really judged three times, what changes is for a person, and a second run costs nothing', async () => {
  const wavering = standIn((_, n) => n === 2);
  await debrief(wavering.ask, 'again');
  expect(wavering.sent()).toBeGreaterThanOrEqual(COST.again[0]);
  expect(wavering.sent()).toBeLessThanOrEqual(COST.again[1]);
  expect(printed.at(-1)).toContain('"done":10');
  const [first] = printed.filter((line) => line.startsWith('{"visit"'));
  expect(first).toBeDefined();
  const before = wavering.sent();
  await debrief(wavering.ask, 'again');
  expect(wavering.sent()).toBe(before);
});

test('read: everything that a person has to read is printed, and no better line that failed', async () => {
  await debrief(standIn(() => false).ask, 'read');
  expect(printed.filter((line) => line.startsWith('\n===')).length).toBe(10);
  expect(printed.filter((line) => line.startsWith('- [')).join('\n')).toMatch(/"get up" \w+: no line/);
});

test('read: a better line that the Listener heard is printed beside the words of the trainee', async () => {
  const quote = 'May I help you up?';
  // The judge writes the same line for every point, and the Listener hears that the trainee asks first.
  const send = async (_: unknown, init?: RequestInit) => {
    const { messages, response_format } = JSON.parse(String(init?.body));
    const { properties } = response_format.json_schema.schema as Schema;
    const fields = (name: string) => Object.keys(properties[name]?.properties ?? {});
    const nothing = { quote: '', confidence: 0 };
    const heard = String(messages.at(-1).content).includes(quote)
      ? [{ event: 'asked_permission', quote, confidence: 1 }]
      : [];
    const content = properties.events
      ? { harmful: Object.fromEntries(fields('harmful').map((one) => [one, nothing])), events: heard, imagined: [] }
      : {
          goals: Object.fromEntries(fields('goals').map((goal) => [goal, { did: [], missed: [] }])),
          lines: Object.fromEntries(fields('lines').map((line) => [line, quote])),
        };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  };
  const own = mkdtempSync(join(tmpdir(), 'read-'));
  await debrief(
    createAsk({ folder: own, limits: { groq: 1000 }, keyOf: () => 'the-key', send: send as typeof fetch }),
    'read',
  );
  rmSync(own, { recursive: true });
  expect(printed.join('\n')).toContain(`"get up" asked_permission: ${quote}`);
});

test('one measurement stays at one service, and the report names it with the model', async () => {
  const asked: string[] = [];
  const ask: Parameters<typeof debrief>[0] = {
    ...{ openKey: () => undefined, calls: [] },
    ask: async ({ link }) => {
      asked.push(`${link.provider}:${link.model}`);
      return { ok: false, why: 'used_up', saved: false };
    },
  };
  await expect(debrief(ask, 'read', 'cloudflare:@cf/openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b')).rejects.toThrow(
    'One measurement stays at one service',
  );
  await expect(debrief(ask, 'read', 'somebody:model')).rejects.toThrow('The services are groq, gemini, cloudflare');
  expect(asked).toEqual([]);
  await debrief(ask, 'read', 'cloudflare:@cf/openai/gpt-oss-120b');
  expect(new Set(asked)).toEqual(new Set(['cloudflare:@cf/openai/gpt-oss-120b']));
  const report = JSON.stringify(printed);
  for (const name of ['cloudflare:@cf/openai/gpt-oss-120b', 'cloudflare:@cf/qwen/qwen3.8-27b'])
    expect(report).toContain(name);
  expect(report).not.toContain('groq');
});
