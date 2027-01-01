// The keys of outside services, for tools and AI tests. On Tanuj's own computer Windows keeps them. Elsewhere they come
// from the environment, under the same names as on a server.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isAccount } from '@caresim/ai';

/** Where the key of a service is: "groq", "gemini" or "sarvam". */
export const keyFile = (service: string): string => join(homedir(), '.caresim', `${service}.txt`);

/**
 * The key, which Windows keeps encrypted for this one account. It is only ever in memory: never on a command line, in a
 * log, in a message or in a file. What PowerShell says about a failure is thrown away, so that it cannot hold a part of it.
 */
export function readKey(file: string): string {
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

/**
 * The key for an AI test: AI_KEY_GROQ, AI_KEY_GEMINI or AI_KEY_CLOUDFLARE from the environment, and otherwise the file. Where both are
 * missing, the error names the two places and nothing that was found in them.
 */
export function keyFor(
  service: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
  fromFile: (file: string) => string = readKey,
): string {
  const name = `AI_KEY_${service.toUpperCase()}`;
  const given = env[name]?.trim();
  if (given) return given;
  const file = keyFile(service);
  if (fromFile === readKey && !existsSync(file))
    throw new Error(`There is no key. It belongs in ${name}, or in ${file}.`);
  return fromFile(file);
}

/** Whose account it is, for a service that wants it in its address. Only from the environment, and no error repeats it. */
export function accountFor(service: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  const name = `AI_ACCOUNT_${service.toUpperCase()}`;
  const given = env[name]?.trim();
  if (isAccount(given)) return given;
  throw new Error(`There is no account ID. It belongs in ${name}: 32 letters and digits.`);
}
