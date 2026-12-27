import { readFile } from 'node:fs/promises';

const read = new Map<string, Promise<string>>();

/** A prompt by its version, such as "listener/1". A released version is never edited (SDD 10.4). */
export function promptText(version: string): Promise<string> {
  const known = read.get(version);
  if (known) return known;
  const text = readFile(new URL(`../prompts/${version}.md`, import.meta.url), 'utf8').then((one) => one.trim());
  read.set(version, text);
  return text;
}
