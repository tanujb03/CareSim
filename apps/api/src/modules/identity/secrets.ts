import argon2 from 'argon2';

/** SDD 3.1: about 0.2 s on the free server, where the library's own settings take 1.4 s. */
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/** Two keyboards can write the same Hindi or Marathi letter in two ways. */
const oneForm = (secret: string) => secret.normalize('NFC');

export const hashSecret = (secret: string): Promise<string> => argon2.hash(oneForm(secret), OPTIONS);

// Of a random secret nobody has. Made once, at the start, with the same settings as every other.
const nobodys = hashSecret(crypto.randomUUID());

/** An ID that does not exist takes as long as a wrong PIN, so the time tells nothing (API 4.1). */
export async function isSecret(hash: string | undefined, secret: string): Promise<boolean> {
  const fits = await argon2.verify(hash ?? (await nobodys), oneForm(secret));
  return hash !== undefined && fits;
}
