// Makes Mr. Joshi's prepared lines with a ready voice of Sarvam: Bulbul v3, speaker "rahul", which Tanuj chose by ear.
//   node tools/voice-lines.mjs try            five lines at three slower paces, and a page to listen to them
//   node tools/voice-lines.mjs lines          every line at its own pace, chosen by ear: hi_pace and mr_pace in lines.csv
//   node tools/voice-lines.mjs lines <pace>   every line at this one pace
//   --most <characters>  sends more than 1,000 characters      --again  makes lines anew that are there already
//   --only hi-03         this one line and nothing else
// Their terms do not allow handing out the finished files on their own, and this repository is public. So the files stay in
// private/, which git ignores.
// It sends only the lines in docs/concept/voice/lines.csv, never anything of a user.
// Docs read on 27 December 2026: docs.sarvam.ai/api-reference/text-to-speech/convert and .../commercial-licensing.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const ADDRESS = 'https://api.sarvam.ai/text-to-speech';
const KEY_FILE = join(homedir(), '.caresim', 'sarvam.txt');
const VOICE = { model: 'bulbul:v3', speaker: 'rahul', speech_sample_rate: 24_000, output_audio_codec: 'wav' };
const LANGUAGES = { hi: 'hi-IN', mr: 'mr-IN' };
/** Rupees for 1,000 characters, pay as you go, before tax. */
const PRICE = 3;
const MOST = 1000;
/** Written another way for the voice, because it then sounded right. The app still shows the line as it is in the list. */
const SAID = { 'hi-10': 'अच्छा, बैठो।', 'mr-11': 'नाव काय तुझं बाळा?' };
const TRY = { lines: { hi: [3, 14, 18], mr: [3, 18] }, paces: [0.9, 0.8, 0.7] };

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
 * The key, which Windows keeps encrypted for this one account. It is only ever in memory: never on a command line, in a
 * log, in a message or in a file. What PowerShell says about a failure is thrown away, so that it cannot hold a part of it.
 */
export function readKey(file = KEY_FILE) {
  if (!existsSync(file)) throw new Error(`There is no key yet. It belongs in ${file}, encrypted by Windows.`);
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

/** Makes what is not there yet. Stops at the first refusal, and never tries again by itself. */
export async function make({ wanted, folder, most, again = false, key, say, address = ADDRESS }) {
  mkdirSync(folder, { recursive: true });
  const listFile = join(folder, 'list.json');
  const list = existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : {};
  const made = (w) => !again && list[w.name]?.text === w.text && existsSync(join(folder, `${w.name}.wav`));
  const todo = wanted.filter((w) => !made(w));
  const characters = todo.reduce((sum, w) => sum + [...w.text].length, 0);
  say(
    `${wanted.length - todo.length} are there already. ${todo.length} to make: ${characters} characters, about ₹${((characters * PRICE) / 1000).toFixed(2)}.`,
  );
  if (todo.length === 0) return 0;
  if (characters > most) throw new Error(`That is more than the ${most} characters allowed. Nothing was sent.`);
  const secret = key();
  for (const w of todo) {
    let answer;
    try {
      answer = await fetch(address, {
        method: 'POST',
        headers: { 'api-subscription-key': secret, 'content-type': 'application/json' },
        body: JSON.stringify({ ...VOICE, text: w.text, language_code: LANGUAGES[w.language], pace: w.pace }),
        signal: AbortSignal.timeout(60_000),
        redirect: 'error',
      });
    } catch {
      throw new Error(`No answer from Sarvam at ${w.name}. Stopped.`);
    }
    if (!answer.ok) {
      // Only the kind of the refusal, from their own list. Their sentence could repeat what was sent.
      const code = await answer.json().then(
        (a) => a?.error?.code,
        () => undefined,
      );
      const kind = /^[a-zA-Z_]{1,60}$/.test(code ?? '') && !secret.includes(code) ? `, ${code}` : '';
      const why =
        { 402: ' The credit is used up.', 403: ' The key was refused.', 429: ' Too many at once, or no credit.' }[
          answer.status
        ] ?? '';
      throw new Error(`Sarvam refused ${w.name}: ${answer.status}${kind}.${why} Stopped, nothing is tried again.`);
    }
    const { audios } = await answer.json();
    const sound = Buffer.from((audios ?? []).join(''), 'base64');
    if (sound.subarray(0, 4).toString('latin1') !== 'RIFF') throw new Error(`${w.name} is not a sound file. Stopped.`);
    const file = join(folder, `${w.name}.wav`);
    writeFileSync(`${file}.part`, sound);
    renameSync(`${file}.part`, file);
    list[w.name] = { text: w.text, language: w.language, line: w.line, pace: w.pace, ...VOICE };
    writeFileSync(listFile, `${JSON.stringify(list, null, 1)}\n`);
    say(`${w.name}: ${w.text}`);
  }
  return todo.length;
}

const escaped = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const listeningPage = (wanted) => `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mr. Joshi's voice</title>
<h1>Mr. Joshi's voice: which pace?</h1>
<ol>
${wanted.map((w) => `<li><p lang="${w.language}">${escaped(w.text)}</p><p>${w.language === 'hi' ? 'Hindi' : 'Marathi'}, line ${w.line}, pace ${w.pace}</p><audio controls preload="none" src="${w.name}.wav"></audio></li>`).join('\n')}
</ol></html>
`;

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
      text: SAID[`${language}-${String(line).padStart(2, '0')}`] ?? row[language],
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
  throw new Error('Say what to do: try, or lines');
}

async function main([step, ...rest]) {
  const lines = readLines(readFileSync(join(ROOT, 'docs/concept/voice/lines.csv'), 'utf8'));
  const after = (name) => (rest.includes(name) ? (rest[rest.indexOf(name) + 1] ?? '') : undefined);
  const wanted = plan(step, lines, /^\d/.test(rest[0] ?? '') ? Number(rest[0]) : undefined, after('--only'));
  const most = Number(after('--most') ?? MOST);
  if (!Number.isInteger(most) || most < 1) throw new Error('--most needs a number of characters');
  const folder = join(ROOT, 'private/voice', step);
  await make({ wanted, folder, most, again: rest.includes('--again'), key: readKey, say: console.log });
  if (step === 'try') writeFileSync(join(folder, 'listen.html'), listeningPage(plan(step, lines)));
  console.log(`They are in ${folder}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
