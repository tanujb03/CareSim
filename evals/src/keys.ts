// The keys of outside services on Tanuj's own computer, for tools and AI tests. On a server they come from its settings.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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
