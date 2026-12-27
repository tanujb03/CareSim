import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { z } from 'zod';

// How Mr. Joshi's voice is made. "python -m unittest test_make_voice", in the same folder, tries the script itself.
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const script = read('docs/concept/voice/make_voice.py');
const lines = read('docs/concept/voice/lines.csv');
const cells = z
  .object({ cells: z.array(z.object({ source: z.array(z.string()), outputs: z.array(z.unknown()).optional() })) })
  .parse(JSON.parse(read('docs/concept/voice/mr_joshi_voice.ipynb')))
  .cells.map((cell) => ({ source: cell.source.join(''), outputs: cell.outputs ?? [] }));
const notebook = cells.map((cell) => cell.source).join('\n\n');

test('the notebook holds the script and the lines as they are, and nothing from a run', () => {
  // If this fails: python make_notebook.py
  expect(notebook).toContain(`r'''${script}'''`);
  expect(notebook).toContain(`r'''${lines}'''`);
  expect(cells.flatMap((cell) => cell.outputs)).toEqual([]);
  // A token of Hugging Face, written into a cell by mistake.
  expect(notebook).not.toMatch(/hf_[A-Za-z0-9]{10}/);
  expect(notebook).toContain('userdata.get("HF_TOKEN")');
});

test('the lines are those of the voice document, section 4.2', () => {
  const section = read('docs/04c-patient-voice.md').split('### 4.2 The lines')[1]?.split('### 4.3')[0] ?? '';
  const table = [...section.matchAll(/^\| (\d+) \| (.+?) \| (.+?) \| (.+?) \| (.+?) \|/gm)].map((row) =>
    row.slice(1, 6),
  );
  // The file puts quotation marks only around what holds a comma.
  const file = lines
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => [...line.matchAll(/"([^"]*)"|([^,]+)/g)].map((part) => part[1] ?? part[2]));
  expect(table).toHaveLength(21);
  expect(file).toEqual(table);
});

test('INV-23 the voice is described in words, without the name of a speaker, and no file from outside is taken', () => {
  const described = [...script.matchAll(/^ {4}"[a-f]_\w+": "(.+)",$/gm)].map((match) => match[1] ?? '');
  expect(described).toHaveLength(6);
  const ordinary = /^ORDINARY = "(.+)"$/m.exec(script)?.[1] ?? '';
  // The speakers that Indic Parler-TTS knows in Hindi and Marathi. Each name stands for a real person.
  const speakers = /\b(Rohit|Divya|Aman|Rani|Sanjay|Sunita|Nikhil|Radha|Varun|Isha)\b/i;
  for (const words of [...described, ordinary]) {
    expect(words).not.toBe('');
    expect(words).not.toMatch(speakers);
    // A name would be a capital letter inside the sentence.
    expect(words.slice(1)).not.toMatch(/[A-Z]/);
  }
  expect(notebook).not.toMatch(/files\.upload|drive\.mount/);
});

test('both models get a numba that Python 3.11 can install', () => {
  const installs = cells.filter(({ source }) => source.includes('"uv", "pip", "install"'));
  expect(installs).toHaveLength(2);
  for (const { source } of installs)
    for (const one of ['numba==0.61.2', 'llvmlite==0.44.0', 'numpy==1.26.4']) expect(source).toContain(`"${one}"`);
});

test('nobody can look up how a sample was made before they have chosen one', () => {
  const beforeTheChoice = notebook.split('#@title 7. Choose')[0] ?? '';
  expect(beforeTheChoice).toContain('make_archive("/content/mr-joshi-samples", "zip", "/content/voice", "samples")');
  expect(beforeTheChoice.match(/make_archive|files\.download/g)).toHaveLength(2);
});

test('INV-15 nothing in the notebook records anybody', () => {
  expect(notebook).not.toMatch(/getUserMedia|MediaRecorder|microphone\(|sounddevice|pyaudio|eval_js/i);
});

test('INV-18 the notebook uses free places only, and no key but the one of Hugging Face', () => {
  const hosts = new Set([...notebook.matchAll(/https?:\/\/([\w.-]+)/g)].map((match) => match[1]));
  expect([...hosts].sort()).toEqual(['github.com', 'huggingface.co']);
  expect([...notebook.matchAll(/userdata\.get\("(\w+)"\)/g)].map((match) => match[1])).toEqual(['HF_TOKEN']);
  expect(notebook).toContain('T4 GPU');
});
