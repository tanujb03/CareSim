// Makes Mr. Joshi's prepared lines with a ready voice of Sarvam: Bulbul v3, speaker "rahul", which Tanuj chose by ear.
//   node tools/voice-lines.mjs try            five lines at three slower paces, and a page to listen to them
//   node tools/voice-lines.mjs women          Meera and Mrs. Fernandes: three described voices each, and a page to listen to them
//   node tools/voice-lines.mjs lines          every line at its own pace, chosen by ear: hi_pace and mr_pace in lines.csv
//   node tools/voice-lines.mjs lines <pace>   every line at this one pace
//   --most <characters>  sends more than 1,000 characters      --again  makes lines anew that are there already
//   --only hi-03         this one line and nothing else
// Their terms do not allow handing out the finished files on their own, and this repository is public. So the files stay in
// private/, which git ignores.
// It sends only what stands in docs/concept/voice, never anything of a user.
// The voices of the two women come from Google's Gemini, free of charge, because there a voice can be described in words.
// Google may read what is sent there. INV-23: a voice is described by age and mood, never after a real person.
// Docs read on 27 December 2026: docs.sarvam.ai/api-reference/text-to-speech/convert and .../commercial-licensing;
// ai.google.dev/gemini-api/docs/voice-design, .../speech-generation, .../pricing and .../terms.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const keyFile = (name) => join(homedir(), '.caresim', name);
const VOICE = { model: 'bulbul:v3', speaker: 'rahul', speech_sample_rate: 24_000, output_audio_codec: 'wav' };
const LANGUAGES = { hi: 'hi-IN', mr: 'mr-IN' };
const MOST = 1000;
const TRY = { lines: { hi: [3, 14, 18], mr: [3, 18] }, paces: [0.9, 0.8, 0.7] };

/** What differs between the two services. */
export const SARVAM = {
  name: 'Sarvam',
  address: 'https://api.sarvam.ai/text-to-speech',
  keyFile: keyFile('sarvam.txt'),
  keyVariable: 'SARVAM_KEY',
  /** Rupees for 1,000 characters, pay as you go, before tax. */
  price: 3,
  pause: 0,
  header: 'api-subscription-key',
  settings: (w) => ({ pace: w.pace, ...VOICE }),
  body: (w) => ({ ...VOICE, text: w.text, language_code: LANGUAGES[w.language], pace: w.pace }),
  sound: (answer) => (answer?.audios ?? []).join(''),
};
const GEMINI_MODEL = 'gemini-3.8-flash-tts';
const GEMINI_ADDRESS = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI = {
  name: 'Gemini',
  address: `${GEMINI_ADDRESS}/interactions`,
  keyFile: keyFile('gemini.txt'),
  keyVariable: 'AI_KEY_GEMINI',
  price: 0,
  /** Free of charge, it takes 3 lines a minute, and about 10 a day until 13:30 in India. Seen on 27 December 2026. */
  pause: 21_000,
  header: 'x-goog-api-key',
  settings: (w) => ({ voice: w.voice, style: w.style, model: GEMINI_MODEL }),
  body: (w) => ({
    model: GEMINI_MODEL,
    input: [
      {
        type: 'user_input',
        content: [{ type: 'text', text: w.text, annotations: [{ type: 'speech_metadata', style: w.style }] }],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: w.voice }] },
  }),
  sound: (answer) =>
    (answer?.steps ?? [])
      .filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content ?? [])
      .findLast((part) => part.type === 'audio')?.data ?? '',
};

/** The rows of a small CSV file. A field in quotes may hold commas. */
export function readLines(text) {
  const [head = [], ...rows] = text
    .trim()
    .split(/\r?\n/)
    .map((row) =>
      [...row.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')),
    );
  return rows.map((row) => Object.fromEntries(head.map((name, i) => [name, row[i] ?? ''])));
}

/**
 * The key: from the environment, as on a computer in the cloud, or else from the file that Windows keeps encrypted for
 * this one account. The script holds it only in memory: never on a command line, in a log, in a message or in a file. What PowerShell says about a failure is thrown away, so that it cannot hold a part of it.
 */
export function readKey({ keyFile: file, keyVariable } = SARVAM, environment = process.env) {
  const given = environment[keyVariable]?.trim();
  if (given) return given;
  if (!existsSync(file))
    throw new Error(`There is no key yet. It belongs in ${keyVariable}, or in ${file}, encrypted by Windows.`);
  const command =
    '$ErrorActionPreference = "Stop"; $s = (Get-Content -Raw -LiteralPath $env:CARESIM_KEY_FILE).Trim() | ConvertTo-SecureString; ' +
    '[Console]::Out.Write([System.Net.NetworkCredential]::new("", $s).Password)';
  const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    env: { ...process.env, CARESIM_KEY_FILE: file },
  });
  const key = run.stdout?.trim();
  if (run.status !== 0 || !key) throw new Error('Windows could not open the key. Only the account that saved it can.');
  return key;
}

/** Sends one request. A refusal stops everything, and nothing is tried again by itself. */
async function send(service, address, secret, body, name) {
  let answer;
  try {
    answer = await fetch(address, {
      method: 'POST',
      headers: { [service.header]: secret, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
      redirect: 'error',
    });
  } catch {
    throw new Error(`No answer from ${service.name} at ${name}. Stopped.`);
  }
  if (answer.ok) return answer.json();
  // Only the kind of the refusal, from their own list. Their sentence could repeat what was sent.
  const error = await answer.json().then(
    (a) => a?.error,
    () => undefined,
  );
  const code = [error?.status, error?.code].find((c) => typeof c === 'string') ?? '';
  const kind = /^[a-zA-Z_]{1,60}$/.test(code) && !secret.includes(code) ? `, ${code}` : '';
  const why =
    { 402: ' The credit is used up.', 403: ' The key was refused.', 429: ' Too many at once, or no credit.' }[
      answer.status
    ] ?? '';
  // Two numbers of their sentence help, and a number cannot hold the key: the limit, and the seconds to wait.
  const limit = /limit: (\d{1,6})\b/.exec(error?.message ?? '')?.[1];
  const wait = /retry in (\d{1,6})\b/i.exec(error?.message ?? '')?.[1];
  const when = `${limit ? ` The limit is ${limit}.` : ''}${wait ? ` Try again in ${wait} seconds.` : ''}`;
  throw new Error(
    `${service.name} refused ${name}: ${answer.status}${kind}.${why}${when} Stopped, nothing is tried again.`,
  );
}

const readList = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const writeList = (file, list) => writeFileSync(file, `${JSON.stringify(list, null, 1)}\n`);

/** Makes what is not there yet. */
export async function make({
  wanted,
  folder,
  most,
  again = false,
  key,
  say,
  service = SARVAM,
  address = service.address,
  pause = service.pause,
}) {
  mkdirSync(folder, { recursive: true });
  const listFile = join(folder, 'list.json');
  const list = readList(listFile);
  const made = (w) =>
    !again &&
    list[w.name]?.text === w.text &&
    list[w.name].voice === w.voice &&
    list[w.name].style === w.style &&
    existsSync(join(folder, `${w.name}.wav`));
  const todo = wanted.filter((w) => !made(w));
  const characters = todo.reduce((sum, w) => sum + [...w.text].length, 0);
  const price = service.price === 0 ? 'free of charge' : `about ₹${((characters * service.price) / 1000).toFixed(2)}`;
  say(`${wanted.length - todo.length} are there already. ${todo.length} to make: ${characters} characters, ${price}.`);
  if (todo.length === 0) return 0;
  if (characters > most) throw new Error(`That is more than the ${most} characters allowed. Nothing was sent.`);
  const secret = key();
  for (const [i, w] of todo.entries()) {
    if (i > 0 && pause > 0) await sleep(pause);
    const sound = Buffer.from(service.sound(await send(service, address, secret, service.body(w), w.name)), 'base64');
    if (sound.subarray(0, 4).toString('latin1') !== 'RIFF') throw new Error(`${w.name} is not a sound file. Stopped.`);
    const file = join(folder, `${w.name}.wav`);
    writeFileSync(`${file}.part`, sound);
    renameSync(`${file}.part`, file);
    list[w.name] = { text: w.text, language: w.language, line: w.line, ...service.settings(w) };
    writeList(listFile, list);
    say(`${w.name}: ${w.text}`);
  }
  return todo.length;
}

/** Has Gemini invent each voice from its description. The voice stays in our project there, so it is asked for once. */
export async function makeVoices({ voices, folder, key, say, address = `${GEMINI_ADDRESS}/voices` }) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, 'voices.json');
  const list = readList(file);
  const todo = voices.filter((v) => list[v.name]?.description !== v.description);
  say(`${voices.length - todo.length} voices are there already. ${todo.length} to make, free of charge.`);
  const secret = todo.length > 0 ? key() : '';
  for (const { name, description } of todo) {
    const voice = {
      model: GEMINI_MODEL,
      type: 'prompted',
      display_name: `CareSim ${name}`,
      gender: 'female',
      language_code: LANGUAGES.hi,
      prompted: { input: description },
    };
    const { id } = await send(GEMINI, address, secret, { store: true, voice }, name);
    if (!/^voice_[\w-]+$/.test(id ?? '')) throw new Error(`${name} came back without a voice. Stopped.`);
    list[name] = { id, description };
    writeList(file, list);
    say(`${name}: made`);
  }
  return Object.fromEntries(voices.map((v) => [v.name, list[v.name].id]));
}

const escaped = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const listeningPage = (wanted) => `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mr. Joshi's voice</title>
<h1>Mr. Joshi's voice: which pace?</h1>
<ol>
${wanted.map((w) => `<li><p lang="${w.language}">${escaped(w.text)}</p><p>${w.language === 'hi' ? 'Hindi' : 'Marathi'}, line ${w.line}, pace ${w.pace}</p><audio controls preload="none" src="${w.name}.wav"></audio></li>`).join('\n')}
</ol></html>
`;

/** Numbered through, so that a number is a whole answer: first the woman, then the line, then the language, then the voice. */
export function planDescribed({ voices, lines }, ids) {
  return lines.flatMap((line) =>
    Object.keys(LANGUAGES).flatMap((language) =>
      voices
        .filter((v) => v.who === line.who)
        .map((v) => ({
          name: `${language}-${line.id}-${v.name}`,
          who: line.who,
          language,
          line: line.id,
          style: line.style,
          voice: ids[v.name],
          voiceName: v.name,
          text: line[language],
        })),
    ),
  );
}
export const describedPage = (wanted) => `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Two women's voices</title>
<h1>Which one sounds like her? Does she sound Indian?</h1>
<p>"None" is a fair answer.</p>
<ol>
${wanted.map((w) => `<li><p lang="${w.language}">${escaped(w.text)}</p><p>${escaped(w.who)}, ${w.language === 'hi' ? 'Hindi' : 'Marathi'}, voice ${w.voiceName.at(-1)}</p><audio controls preload="none" src="${w.name}.wav"></audio></li>`).join('\n')}
</ol></html>
`;

/** Some lines are written another way for the voice, because it then sounded right. The app shows them as they are. */
const spelledFor = (row, language) => row[`${language}_spoken`] || row[language];

/** What each step makes, in the order of the page. */
export function plan(step, lines, pace, only) {
  const all = everything(step, lines, pace);
  if (only === undefined) return all;
  const chosen = all.filter((w) => w.name.startsWith(`${only}-`));
  if (!/^(hi|mr)-\d\d$/.test(only) || chosen.length === 0)
    throw new Error('--only needs a line of this step, such as hi-03');
  return chosen;
}

function everything(step, lines, pace) {
  const one = (language, line, at) => {
    const row = lines.find((l) => Number(l.n) === line);
    if (!row?.[language]) throw new Error(`lines.csv has no line ${line} in ${language}`);
    return {
      name: `${language}-${String(line).padStart(2, '0')}-pace-${at}`,
      language,
      line,
      pace: at,
      text: spelledFor(row, language),
    };
  };
  if (step === 'try')
    return Object.entries(TRY.lines).flatMap(([language, numbers]) =>
      numbers.flatMap((n) => TRY.paces.map((at) => one(language, n, at))),
    );
  if (step === 'lines') {
    if (pace !== undefined && !(pace >= 0.5 && pace <= 2)) throw new Error('A pace is a number from 0.5 to 2');
    // A line without a pace is left out: Tanuj heard it, and none of its takes was good.
    return Object.keys(LANGUAGES).flatMap((language) =>
      lines
        .filter((l) => pace !== undefined || l[`${language}_pace`])
        .map((l) => one(language, Number(l.n), pace ?? Number(l[`${language}_pace`]))),
    );
  }
  throw new Error('Say what to do: try, lines, or women');
}

async function women(folder, most, again) {
  const described = JSON.parse(readFileSync(join(ROOT, 'docs/concept/voice/described.json'), 'utf8'));
  const shared = { folder, key: () => readKey(GEMINI), say: console.log };
  const wanted = planDescribed(described, await makeVoices({ ...shared, voices: described.voices }));
  await make({ ...shared, wanted, most, again, service: GEMINI });
  writeFileSync(join(folder, 'listen.html'), describedPage(wanted));
}

async function main([step, ...rest]) {
  const lines = readLines(readFileSync(join(ROOT, 'docs/concept/voice/lines.csv'), 'utf8'));
  const after = (name) => (rest.includes(name) ? (rest[rest.indexOf(name) + 1] ?? '') : undefined);
  const most = Number(after('--most') ?? MOST);
  if (!Number.isInteger(most) || most < 1) throw new Error('--most needs a number of characters');
  const folder = join(ROOT, 'private/voice', step ?? '');
  if (step === 'women') {
    await women(folder, most, rest.includes('--again'));
    console.log(`They are in ${folder}`);
    return;
  }
  const wanted = plan(step, lines, /^\d/.test(rest[0] ?? '') ? Number(rest[0]) : undefined, after('--only'));
  await make({ wanted, folder, most, again: rest.includes('--again'), key: () => readKey(SARVAM), say: console.log });
  if (step === 'try') writeFileSync(join(folder, 'listen.html'), listeningPage(plan(step, lines)));
  console.log(`They are in ${folder}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
