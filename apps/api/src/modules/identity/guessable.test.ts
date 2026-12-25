import argon2 from 'argon2';
import { afterAll, expect, test } from 'vitest';
import { addDemo, demoLogins, KNOWN_HERE } from '../../data/demo.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newToken } from '../../keyed.ts';
import { testDatabase } from '../../test/server.ts';
import { guessable } from './guessable.ts';

const { db, close } = await testDatabase();
await migrate(db);
/** Easier to compute than a real one, and checked by the same function: a hash says itself how it was made. */
const hashSecret = (secret: string) => argon2.hash(secret, { memoryCost: 1024, timeCost: 2, parallelism: 1 });
afterAll(() => close());

const known = Object.values(KNOWN_HERE);
const users = system(db, 'users');
const logins = demoLogins();
const setSecret = async (login: string, secret: string) =>
  users.updateOne({ login }, { $set: { secretHash: await hashSecret(secret) } });
/** Trying all 1,110 takes many seconds. Which ones are easy has a test in packages/contracts. */
const few = (pin: string) => ['000000', '123456'].includes(pin);

test('every test account is looked at, and the secrets of this repository are found in all of them', async () => {
  await addDemo(db, { pin: await hashSecret(KNOWN_HERE.pin), password: await hashSecret(KNOWN_HERE.password) });
  expect(logins).toHaveLength(await users.countDocuments());
  const { found, checked, closed } = await guessable(db, { logins, known, isEasyPin: few });
  expect(found).toHaveLength(checked);
  expect(checked).toBeGreaterThan(75);
  expect(checked + closed).toBe(logins.length);
});

test('as the seed leaves them on a database elsewhere, none can be guessed; then each weak one is named', async () => {
  const four = ['SHAKTI-0417', 'SHAKTI-0418', 'kavita@example.org', 'neha@example.org'];
  const [pin, password] = [await hashSecret(newToken()), await hashSecret(newToken())];
  await users.updateMany({ login: /@/, secretHash: { $exists: true } }, { $set: { secretHash: password } });
  await users.updateMany({ login: /^[A-Z]/ }, { $set: { secretHash: pin } });
  expect((await guessable(db, { logins: four, known, isEasyPin: few })).found).toEqual([]);

  await setSecret('SHAKTI-0417', '000000');
  await setSecret('SHAKTI-0418', '000418');
  await setSecret('kavita@example.org', 'Kavita@123');
  await setSecret('neha@example.org', 'a long one nobody would try');
  const { found } = await guessable(db, { logins: four, known, isEasyPin: few });
  expect(found).toEqual(['SHAKTI-0417', 'SHAKTI-0418', 'kavita@example.org']);
});
