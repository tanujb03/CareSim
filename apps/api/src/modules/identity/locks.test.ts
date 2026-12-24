import { afterAll, afterEach, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { createLimiter, memoryCounts } from '../../http/limits.ts';
import { newPhone, type Phone, PIN, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';

const database = await testDatabase();
await migrate(database.db);
const { server, person, identity } = await signInServer(database);
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const START = Date.now();
const MINUTE = 60_000;
const at = (minutes: number) => setNow(new Date(START + minutes * MINUTE));
const WRONG = '000001';
/** Through our web app, from one address. */
const from = (visitor: string) => newPhone(server, { 'x-caresim-visitor': visitor });
const says = async (phone: Phone, login: string, secret = WRONG) => {
  const { status, answer } = await phone.signIn(login, secret);
  return status === 200 ? 'in' : `${answer.code} ${answer.details?.triesLeft ?? ''}`.trim();
};

test('five wrong tries lock the ID on that device for 15 minutes, counted from the fifth', async () => {
  const { login } = await person();
  const phone = from('10.0.0.1');
  at(0);
  for (const left of [4, 3, 2]) expect(await says(phone, login)).toBe(`BAD_CREDENTIALS ${left}`);
  at(10);
  for (const left of [1, 0]) expect(await says(phone, login)).toBe(`BAD_CREDENTIALS ${left}`);
  const { status, answer, headers } = await phone.signIn(login);
  expect([status, answer.code, answer.retry]).toEqual([429, 'SIGN_IN_LOCKED', 'later']);
  expect(answer.details.until).toBe(new Date(START + 25 * MINUTE).toISOString());
  expect(headers.get('retry-after')).toBe('900');
  // Another ID on the same phone, and this ID on another phone, are not locked.
  expect(await says(phone, (await person()).login, PIN)).toBe('in');
  expect(await says(from('10.0.0.1'), login, PIN)).toBe('in');
  at(24.9);
  expect(await says(phone, login, PIN)).toBe('SIGN_IN_LOCKED');
  at(25.1);
  expect(await says(phone, login, PIN)).toBe('in');
});

test('the right PIN sets the count back', async () => {
  const { login } = await person();
  const phone = from('10.0.0.2');
  for (let i = 0; i < 4; i++) await says(phone, login);
  expect(await says(phone, login, PIN)).toBe('in');
  expect(await says(phone, login)).toBe('BAD_CREDENTIALS 4');
});

test('25 trainees behind one address sign in at once, after a few mistakes', async () => {
  const people = await Promise.all(Array.from({ length: 25 }, () => person()));
  const phones = people.map(({ login }) => ({ login, phone: from('10.0.0.3') }));
  const wrong = await Promise.all(phones.map(({ login, phone }) => says(phone, login)));
  expect(new Set(wrong)).toEqual(new Set(['BAD_CREDENTIALS 4']));
  const right = await Promise.all(phones.map(({ login, phone }) => says(phone, login, PIN)));
  expect(right).toEqual(Array(25).fill('in'));
});

test('a stranger on the same Wi-Fi cannot lock a trainee out of their own phone', async () => {
  const { login } = await person();
  const own = from('10.0.0.4');
  at(0);
  expect(await says(own, login, PIN)).toBe('in');
  // As fast as they like, with a new browser each time: every limit and lock for strangers is reached.
  const heard = new Set<string>();
  for (let round = 0; round < 6; round++) {
    at(round * 1.1);
    for (let i = 0; i < 12; i++) heard.add((await says(from('10.0.0.4'), login)).split(' ')[0] ?? '');
  }
  expect(heard).toEqual(new Set(['BAD_CREDENTIALS', 'RATE_LIMITED', 'SIGN_IN_LOCKED']));
  // And 60 wrong tries for other IDs close the address itself.
  for (let i = 0; i < 60; i++) await says(from('10.0.0.4'), `OTHERS-${1000 + i}`);
  expect(await says(from('10.0.0.4'), 'OTHERS-2000')).toBe('RATE_LIMITED');
  expect(await says(own, login)).toBe('BAD_CREDENTIALS 4');
  expect(await says(own, login, PIN)).toBe('in');
}, 30_000);

test('a guess spread over 30 devices and 30 addresses is stopped, until a reset', async () => {
  const [real, invented] = [(await person()).login, 'NOBODY-7777'];
  for (const login of [real, invented]) {
    const heard: string[] = [];
    for (let i = 0; i < 30; i++) {
      at(i * 7);
      heard.push(await says(from(`10.1.0.${i}`), login));
    }
    expect(heard.filter((answer) => answer.startsWith('BAD_CREDENTIALS'))).toHaveLength(20);
    // Not even the right PIN: otherwise the guessing could go on.
    expect(new Set(heard.slice(20))).toEqual(new Set(['SIGN_IN_LOCKED']));
  }
  // It stays closed after the day is over, for an ID that does not exist too.
  at(60 * 24 * 40);
  for (const login of [real, invented]) {
    const { answer, headers } = await from('10.1.1.1').signIn(login);
    expect([answer.code, answer.details, headers.get('retry-after')]).toEqual(['SIGN_IN_LOCKED', undefined, undefined]);
  }
  // The trainer's reset gives a new code (S1-06). Using it opens the door for new phones again.
  const code = { hash: identity.codeHash(real, 'ABC234'), until: new Date(START + 60 * 24 * 41 * MINUTE) };
  await system(database.db, 'users').updateOne({ login: real }, { $set: { code } });
  const activated = await from('10.1.1.2').post('/auth/activate', {
    ...{ login: real, code: 'ABC234', newSecret: PIN, adultConfirmed: true },
  });
  expect(activated.status).toBe(200);
  expect(await says(from('10.1.1.3'), real, PIN)).toBe('in');
}, 30_000);

test('nineteen wrong tries a day do not close it', async () => {
  const { login } = await person();
  for (let i = 0; i < 19; i++) {
    at(i * 7);
    await says(from(`10.2.0.${i}`), login);
  }
  at(60 * 24 + 1);
  expect(await says(from('10.2.1.1'), login)).toBe('BAD_CREDENTIALS 4');
});

test('forty guesses at once from new browsers: at most twenty are looked at', async () => {
  const { login } = await person();
  // Without the limit of ten a minute, to see what the lock does by itself.
  const none = { count: async () => undefined, tryOut: createLimiter(memoryCounts(), memoryCounts(), 'k').tryOut };
  const open = await signInServer(database, { limiter: none });
  const phones = Array.from({ length: 40 }, () => newPhone(open.server));
  const heard = await Promise.all(phones.map((phone) => says(phone, login)));
  const looked = heard.filter((answer) => answer.startsWith('BAD_CREDENTIALS'));
  expect(looked.length).toBeGreaterThan(0);
  expect(looked.length).toBeLessThanOrEqual(20);
  await open.server.close();
});

test('an unlocked phone in the wrong hands: five guesses at the PIN, even without its cookies', async () => {
  const { login } = await person();
  const phone = from('10.0.0.6');
  await phone.signIn(login);
  const change = (current: string) => {
    phone.jar.delete('cs_device');
    return phone.post('/me/secret', { current, next: '730164' });
  };
  for (const left of [4, 3, 2, 1, 0]) expect((await change(WRONG)).answer.details.triesLeft).toBe(left);
  const { status, answer, headers } = await change(PIN);
  expect([status, answer.code, headers.get('retry-after')]).toEqual([429, 'RATE_LIMITED', '900']);
});

test('60 wrong tries by neighbours do not stop someone from changing their PIN', async () => {
  const phone = from('10.0.0.7');
  await phone.signIn((await person()).login);
  for (let i = 0; i < 60; i += 20)
    await Promise.all(Array.from({ length: 20 }, (_, n) => says(from('10.0.0.7'), `OTHERS-${3000 + i + n}`)));
  expect(await says(from('10.0.0.7'), 'OTHERS-4000')).toBe('RATE_LIMITED');
  expect((await phone.post('/me/secret', { current: PIN, next: '730164' })).status).toBe(204);
});

test('60 wrong codes from one address are enough', async () => {
  const guess = (n: number) =>
    from('10.0.0.8').post('/auth/activate', {
      ...{ login: `OTHERS-${5000 + n}`, code: 'ABC234', newSecret: PIN, adultConfirmed: true },
    });
  for (let i = 0; i < 60; i += 20) {
    const heard = await Promise.all(Array.from({ length: 20 }, (_, n) => guess(i + n)));
    expect(new Set(heard.map(({ answer }) => answer.code))).toEqual(new Set(['CODE_INVALID']));
  }
  expect((await guess(60)).answer.code).toBe('RATE_LIMITED');
});

test('the saved counts name no login', async () => {
  const all = JSON.stringify(await system(database.db, 'limits').find().toArray());
  expect(all).toContain('lock/strangers');
  expect(all).not.toMatch(/SHAKTI|NOBODY/);
});
