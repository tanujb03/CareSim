import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
// @ts-expect-error a plain script without types
import {
  describedPage,
  GEMINI,
  listeningPage,
  make,
  makeVoices,
  plan,
  planDescribed,
  readKey,
  readLines,
  SARVAM,
} from '../../tools/voice-lines.mjs';

const KEY = 'sk_made-up-key-7f3a9c';
const SOUND = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40)]).toString('base64');
const LINES = readLines(readFileSync(`${import.meta.dirname}/../../docs/concept/voice/lines.csv`, 'utf8'));

let server: Server;
let address: string;
let folder: string;
let said: string[];
let asked: { key: string | undefined; url: string | undefined; body: Record<string, unknown> }[];
let answer: (n: number) => { status: number; body: unknown };

beforeEach(async () => {
  said = [];
  asked = [];
  answer = () => ({ status: 200, body: { audios: [SOUND] } });
  folder = mkdtempSync(join(tmpdir(), 'caresim-voice-'));
  server = createServer((request, response) => {
    let text = '';
    request.on('data', (part) => {
      text += part;
    });
    request.on('end', () => {
      const key = request.headers['api-subscription-key'] ?? request.headers['x-goog-api-key'];
      asked.push({ key: key as string | undefined, url: request.url, body: JSON.parse(text) });
      const { status, body } = answer(asked.length);
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/text-to-speech`;
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  rmSync(folder, { recursive: true });
});

const run = (more: object = {}) =>
  make({
    wanted: plan('try', LINES),
    folder,
    most: 1000,
    key: () => KEY,
    say: (s: string) => said.push(s),
    address,
    ...more,
  });
/** Everything the script wrote or said. */
const everything = () =>
  [...said, ...readdirSync(folder).map((name) => name + readFileSync(join(folder, name), 'latin1'))].join('\n');

test('it reads all 21 lines, also those with a comma in them', () => {
  expect(LINES).toHaveLength(21);
  expect(LINES[2]).toMatchObject({ n: '3', hi: 'नहीं, नहीं। मुझे नहीं नहाना।', mr: 'नाही, नाही. मला नको आंघोळ.' });
  expect(LINES.every((l: Record<string, string>) => l['hi'] && l['mr'])).toBe(true);
});

test('the lines are those of the voice document, section 4.2', () => {
  const document = readFileSync(`${import.meta.dirname}/../../docs/04c-patient-voice.md`, 'utf8');
  const section = document.split('### 4.2 The lines')[1]?.split('### 4.3')[0] ?? '';
  const table = [...section.matchAll(/^\| (\d+) \| (.+?) \| (.+?) \| (.+?) \| (.+?) \|/gm)].map((row) =>
    row.slice(1, 6),
  );
  expect(LINES.map((l: Record<string, string>) => [l['n'], l['mood'], l['hi'], l['mr'], l['meaning']])).toEqual(table);
});

test('it sends only lines of the file, with the chosen voice, and the key only in the header', async () => {
  await run();
  expect(asked).toHaveLength(15);
  const known = LINES.flatMap((l: Record<string, string>) => [l['hi'], l['mr']]);
  for (const { key, body } of asked) {
    expect(key).toBe(KEY);
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(known).toContain(body['text']);
    expect(body).toMatchObject({ model: 'bulbul:v3', speaker: 'rahul' });
  }
  expect(new Set(asked.map((a) => a.body['pace']))).toEqual(new Set([0.9, 0.8, 0.7]));
  expect(everything()).not.toContain(KEY);
});

test('the key is in nothing it says or writes, also when the service repeats it', async () => {
  for (const body of [
    { error: { code: KEY, message: `bad key ${KEY}` } },
    { error: { code: 'x', message: KEY } },
    KEY,
  ]) {
    answer = () => ({ status: 403, body });
    const error = await run().then(() => '', String);
    expect(error).toContain('The key was refused');
    expect(error + everything()).not.toContain(KEY);
  }
});

test('it says the price first, and sends nothing above the limit', async () => {
  await expect(run({ most: 50 })).rejects.toThrow('Nothing was sent');
  expect(asked).toEqual([]);
  expect(said[0]).toMatch(/15 to make: \d+ characters, about ₹\d+\.\d\d/);
});

test('what is there is not paid for again, unless asked, or unless the line has changed', async () => {
  await run();
  await run();
  expect(asked).toHaveLength(15);
  const [first, ...rest] = plan('try', LINES);
  await run({ wanted: [{ ...first, text: 'कौन है?' }, ...rest] });
  expect(asked).toHaveLength(16);
  await run({ again: true });
  expect(asked).toHaveLength(31);
});

test('one line can be made again alone, and the old file stays until the new one is there', async () => {
  await run();
  const one = plan('try', LINES, undefined, 'hi-03');
  expect(one.map((w: { name: string }) => w.name)).toEqual(['hi-03-pace-0.9', 'hi-03-pace-0.8', 'hi-03-pace-0.7']);
  answer = () => ({ status: 500, body: {} });
  await expect(run({ wanted: one, again: true })).rejects.toThrow('500');
  expect(readdirSync(folder).filter((name) => name.endsWith('.wav'))).toHaveLength(15);
  for (const wrong of ['hi-04', 'hi-3', '', '../x'])
    expect(() => plan('try', LINES, undefined, wrong)).toThrow('--only');
});

test('it stops at the first refusal and does not try again, and keeps what it has', async () => {
  for (const status of [402, 429, 500]) {
    asked = [];
    answer = (n) =>
      n < 3
        ? { status: 200, body: { audios: [SOUND] } }
        : { status, body: { error: { code: 'insufficient_quota_error' } } };
    await expect(run({ again: true })).rejects.toThrow(`${status}`);
    expect(asked).toHaveLength(3);
  }
  expect(readdirSync(folder).filter((name) => name.endsWith('.wav'))).toHaveLength(2);
  expect(readdirSync(folder).some((name) => name.endsWith('.part'))).toBe(false);
});

test('without a key it says so in one sentence', () => {
  const nowhere = join(folder, 'no-key.txt');
  expect(() => readKey({ keyFile: nowhere, keyVariable: 'SARVAM_KEY' }, {})).toThrow('There is no key yet');
  expect(existsSync(nowhere)).toBe(false);
});

test('every prepared line of the bath in Hindi and Marathi has a voice, and is shown as it is in the list', () => {
  const bath = JSON.parse(readFileSync(`${import.meta.dirname}/../../content/scenarios/bath.json`, 'utf8'));
  const prepared = (language: string) =>
    Object.values(bath.content.text[language].stages as Record<string, { fallback: string[] }>).map((s) => s.fallback);
  for (const language of ['hi', 'mr']) {
    const voiced = LINES.filter((l: Record<string, string>) => l[`${language}_pace`]).map(
      (l: Record<string, string>) => l[language],
    );
    expect(
      prepared(language)
        .flat()
        .filter((text) => !voiced.includes(text)),
    ).toEqual([]);
  }
  for (const language of ['en', 'hi', 'mr']) expect(prepared(language).map((s) => s.length)).toEqual([4, 4, 3]);
  // Spelled another way for the voice only.
  const all = plan('lines', LINES) as { name: string; text: string }[];
  expect(all.find((w) => w.name.startsWith('hi-10'))?.text).toBe('अच्छा, बैठो।');
  expect(LINES[9]['hi']).toBe('अच्छा… बैठो।');
});

test('each line has the pace that was chosen by ear, and the hmm is left out', () => {
  const all = plan('lines', LINES) as { name: string; language: string; line: number; pace: number }[];
  expect(all).toHaveLength(40);
  expect(all.filter((w) => w.line === 9)).toEqual([]);
  expect(all.find((w) => w.language === 'hi' && w.line === 3)?.pace).toBe(0.9);
  expect(all.find((w) => w.language === 'mr' && w.line === 3)?.pace).toBe(0.7);
  expect(plan('lines', LINES, 0.8)).toHaveLength(42);
  expect(() => plan('lines', LINES, 3)).toThrow('pace');
  expect(listeningPage(plan('try', LINES)).match(/<audio/g)).toHaveLength(15);
});

// Meera and Mrs. Fernandes: voices described in words, from a second service.
const DESCRIBED = JSON.parse(readFileSync(`${import.meta.dirname}/../../docs/concept/voice/described.json`, 'utf8'));
const spoken = {
  steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'audio', data: SOUND }] }],
};
const runDescribed = async (more: object = {}, described = DESCRIBED) => {
  const base = address.replace('/text-to-speech', '');
  const shared = { folder, key: () => KEY, say: (s: string) => said.push(s) };
  const ids = await makeVoices({ ...shared, voices: described.voices, address: `${base}/voices` });
  const wanted = planDescribed(described, ids);
  return make({ ...shared, wanted, most: 1000, service: GEMINI, address: `${base}/interactions`, pause: 0, ...more });
};
const answerGemini = (n: number) =>
  asked[n - 1]?.url === '/voices'
    ? { status: 200, body: { id: `voice_${n}`, sample_audio: { data: SOUND } } }
    : { status: 200, body: spoken };

test('each woman gets three described voices, and each voice says her two lines in Hindi and Marathi', async () => {
  answer = answerGemini;
  await runDescribed();
  const voices = asked.filter((a) => a.url === '/voices');
  const lines = asked.filter((a) => a.url === '/interactions');
  expect([voices.length, lines.length]).toEqual([6, 24]);
  expect(asked.every((a) => a.key === KEY && !JSON.stringify(a.body).includes(KEY))).toBe(true);
  expect(everything()).not.toContain(KEY);
  expect(readdirSync(folder).filter((name) => name.endsWith('.wav'))).toHaveLength(24);
  expect(describedPage(planDescribed(DESCRIBED, {})).match(/<audio/g)).toHaveLength(24);
});

test('INV-23: a voice is only described in words, never copied from a sample or built on another voice', async () => {
  answer = answerGemini;
  await runDescribed();
  for (const { body } of asked.filter((a) => a.url === '/voices')) {
    const { voice } = body as { voice: Record<string, unknown> };
    expect(voice['type']).toBe('prompted');
    expect(Object.keys(voice['prompted'] as object)).toEqual(['input']);
    expect(voice).not.toHaveProperty('replicated');
  }
});

test('a described voice is kept and used again, and made anew only when its description changes', async () => {
  answer = answerGemini;
  await runDescribed();
  await runDescribed();
  expect(asked).toHaveLength(30);
  const [first, ...rest] = DESCRIBED.voices;
  await runDescribed({}, { ...DESCRIBED, voices: [{ ...first, description: 'Another one.' }, ...rest] });
  // One voice, and the four lines it says.
  expect(asked).toHaveLength(35);
});

test('the second service also stops at the first refusal, without repeating the key', async () => {
  answer = (n) =>
    n < 9
      ? answerGemini(n)
      : { status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED', message: `${KEY} limit: 10, retry in 41.5s` } } };
  const error = await runDescribed().then(() => '', String);
  expect(error).toContain('429, RESOURCE_EXHAUSTED');
  expect(error).toContain('The limit is 10. Try again in 41 seconds.');
  expect(asked).toHaveLength(9);
  expect(error + everything()).not.toContain(KEY);
  answer = answerGemini;
  await runDescribed();
  // The six voices and the two lines that were there are not asked for again.
  expect(asked).toHaveLength(9 + 22);
});

test('a key in the environment comes before the file, and shows in nothing the script says or writes', async () => {
  const environment = { SARVAM_KEY: ` ${KEY}\n`, AI_KEY_GEMINI: `${KEY}-g` };
  expect([SARVAM.keyVariable, GEMINI.keyVariable]).toEqual(['SARVAM_KEY', 'AI_KEY_GEMINI']);
  await run({ key: () => readKey(SARVAM, environment) });
  expect(asked).toHaveLength(15);
  expect(asked.every((a) => a.key === KEY)).toBe(true);
  answer = answerGemini;
  asked = [];
  await runDescribed({ key: () => readKey(GEMINI, environment) });
  const lines = asked.filter((a) => a.url === '/interactions');
  expect(lines).toHaveLength(24);
  expect(lines.every((a) => a.key === `${KEY}-g`)).toBe(true);
  answer = () => ({ status: 403, body: { error: { status: KEY, message: `${KEY}-g` } } });
  const refused = await runDescribed({ again: true, key: () => readKey(GEMINI, environment) }).then(() => '', String);
  expect(refused).toContain('The key was refused');
  expect(refused + everything()).not.toContain(KEY);
  // An empty variable counts as none.
  const service = { keyFile: join(folder, 'no-key.txt'), keyVariable: 'SARVAM_KEY' };
  expect(() => readKey(service, { ...environment, SARVAM_KEY: '' })).toThrow('There is no key yet');
});
