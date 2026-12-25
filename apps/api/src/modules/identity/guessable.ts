import type { Db } from 'mongodb';
import { system } from '../../data/repository.ts';
import { isEmail } from './codes.ts';
import { isSecret } from './secrets.ts';

/** The login's own digits, such as 000417 for SHAKTI-0417. */
function pinsFor(login: string): string[] {
  const digits = login.replace(/\D/g, '');
  return [digits.padStart(6, '0'), digits.padEnd(6, '0')];
}

/** The usual first tries that are long enough to be a password here, and the parts of the email itself. */
function passwordsFor(login: string): string[] {
  const [name = '', place = ''] = login.split('@');
  const common = ['password', 'caresim', 'qwerty', 'welcome', 'admin', 'letmein', 'india', 'namaste', 'demo', name];
  const ends = ['123', '1234', '12345', '123456', '@123', '@1234', '2025', '2026', '@2026', '!'];
  const words = common.flatMap((word) => [word, word.charAt(0).toUpperCase() + word.slice(1)]);
  return [
    ...['1234567890', '0123456789', '0987654321', '1111111111', 'qwertyuiop', 'passwordpassword', 'demo-password'],
    ...[login, name + place, `${name}${name}`, 'shakti-training', 'caresimcaresim', 'caresim-demo'],
    ...words.flatMap((word) => ends.map((end) => word + end)),
  ];
}

type Asked = {
  readonly logins: readonly string[];
  /** Secrets that are written down somewhere, such as in this repository. */
  readonly known: readonly string[];
  /** All that the app itself calls easy are tried. */
  readonly isEasyPin: (pin: string) => boolean;
};
export type Guessed = {
  /** The logins whose secret was found. The secret itself is not told. */
  readonly found: readonly string[];
  readonly checked: number;
  /** Not there, or without a secret. Nobody can sign in as them. */
  readonly closed: number;
};

/** Tries what a stranger would try first, with the saved hashes, so no sign-in is locked by it. */
export async function guessable(db: Db, { logins, known, isEasyPin }: Asked): Promise<Guessed> {
  const people = await system(db, 'users')
    .find({ login: { $in: [...logins] }, secretHash: { $exists: true }, secretEndedAt: { $exists: false } })
    .project<{ login: string; secretHash: string }>({ login: 1, secretHash: 1 })
    .toArray();
  // People who were added together share one hash. Trying it once for all of them saves most of the time.
  const pins = Array.from({ length: 1_000_000 }, (_, n) => String(n).padStart(6, '0')).filter(isEasyPin);
  const byHash = Map.groupBy(people, ({ secretHash }) => secretHash);
  const found: string[] = [];
  for (const [hash, same] of byHash) {
    const guesses = same.flatMap(({ login }) => (isEmail(login) ? passwordsFor(login) : pinsFor(login)));
    const easy = same.some(({ login }) => !isEmail(login)) ? pins : [];
    const open = [...new Set([...known, ...easy, ...guesses])];
    let isFound = false;
    // Four at once, as many as Node.js works on side by side.
    const one = async () => {
      for (let guess = open.shift(); guess !== undefined && !isFound; guess = open.shift())
        if (await isSecret(hash, guess)) isFound = true;
    };
    await Promise.all([one(), one(), one(), one()]);
    if (isFound) found.push(...same.map(({ login }) => login));
  }
  return { found: found.sort(), checked: people.length, closed: logins.length - people.length };
}
