import { expect, test } from 'vitest';
import { accountFor, keyFile, keyFor } from './keys.ts';

const fromFile = (file: string) => `the key in ${file}`;

test('a key comes from the environment first, and then from the file', () => {
  expect(keyFor('groq', { AI_KEY_GROQ: ' from-outside\n' }, fromFile)).toBe('from-outside');
  for (const empty of [{}, { AI_KEY_GROQ: '' }, { AI_KEY_GROQ: '  ' }, { AI_KEY_GEMINI: 'of another service' }])
    expect(keyFor('groq', empty, fromFile)).toBe(`the key in ${keyFile('groq')}`);
});

test('without a key the error names both places, and no key of another service', () => {
  const missing = () => keyFor('nobody', { AI_KEY_GROQ: 'secret-one' });
  expect(missing).toThrow('AI_KEY_NOBODY');
  expect(missing).toThrow(/^((?!secret-one).)*$/s);
});

test('the ID of an account comes from the environment, and an error does not repeat what stood there', () => {
  const account = '0123456789abcdef0123456789abcdef';
  expect(accountFor('cloudflare', { AI_ACCOUNT_CLOUDFLARE: ` ${account}\n` })).toBe(account);
  for (const bad of [undefined, '', 'somebody', `${account}/..`]) {
    const ask = () => accountFor('cloudflare', { AI_ACCOUNT_CLOUDFLARE: bad });
    expect(ask).toThrow('AI_ACCOUNT_CLOUDFLARE');
    expect(ask).toThrow(/^((?!somebody|0123).)*$/s);
  }
});
