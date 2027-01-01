import { expect, test } from 'vitest';
import { type AiSettings, type Link, leftOutForPeople, readAiSettings } from './settings.ts';

const FULL = {
  AI_CHAIN_LISTENER: 'groq:openai/gpt-oss-20b, groq:qwen/qwen3.8-27b',
  AI_CHAIN_PATIENT: 'groq:openai/gpt-oss-120b,gemini:gemini-3.8-flash',
  ...{ AI_KEY_GROQ: 'secret-1', AI_LIMIT_GROQ: '100', AI_KEY_GEMINI: 'secret-2', AI_LIMIT_GEMINI: '20' },
};

test('reads who is asked, in order. Without any setting there is no AI, and nothing is wrong', () => {
  const { settings, wrong } = readAiSettings(FULL);
  expect(wrong).toEqual([]);
  expect(settings.chains.listener).toEqual([
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'groq', model: 'qwen/qwen3.8-27b' },
  ]);
  expect([settings.limits, settings.chains.debrief]).toEqual([{ groq: 100, gemini: 20 }, []]);
  const none = readAiSettings({});
  expect([none.wrong, none.settings.chains.patient, none.settings.keys]).toEqual([[], [], {}]);
});

test('a person’s words go to Groq only, and to nobody if the setting is empty', () => {
  const { settings } = readAiSettings(FULL);
  expect(settings.forPeople).toEqual(['groq']);
  expect(leftOutForPeople(settings, ['listener', 'patient'])).toEqual(['gemini']);
  expect(readAiSettings({ ...FULL, AI_FOR_PEOPLE: '' }).settings.forPeople).toEqual([]);
});

test('INV-18 says which settings are wrong, and never what is in them. A limit has to be there', () => {
  const { AI_LIMIT_GROQ: _, ...noLimit } = FULL;
  expect(readAiSettings(noLimit).wrong).toEqual(['AI_LIMIT_GROQ']);
  const bad = { ...FULL, AI_CHAIN_LISTENER: 'secret-3:x, groq:', AI_LIMIT_GEMINI: 'many', AI_KEY_GROQ: ' ' };
  const { wrong } = readAiSettings({ ...bad, AI_FOR_PEOPLE: 'secret-4' });
  expect([...wrong].sort()).toEqual(['AI_CHAIN_LISTENER', 'AI_FOR_PEOPLE', 'AI_KEY_GROQ', 'AI_LIMIT_GEMINI']);
  expect(wrong.join()).not.toContain('secret');
});

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const CLOUD = {
  AI_CHAIN_PATIENT: 'cloudflare:@cf/openai/gpt-oss-120b',
  ...{ AI_KEY_CLOUDFLARE: 'secret-5', AI_LIMIT_CLOUDFLARE: '50', AI_ACCOUNT_CLOUDFLARE: ACCOUNT },
};

test('Cloudflare wants an account beside its key, and nothing else may stand there', () => {
  const { settings, wrong } = readAiSettings(CLOUD);
  expect([wrong, settings.accounts]).toEqual([[], { cloudflare: ACCOUNT }]);
  for (const bad of ['', ' ', 'secret-6', `${ACCOUNT}0`, '../../user/tokens', `${ACCOUNT.slice(3)}/..`])
    expect(readAiSettings({ ...CLOUD, AI_ACCOUNT_CLOUDFLARE: bad }).wrong, bad).toEqual(['AI_ACCOUNT_CLOUDFLARE']);
  // Nobody else is asked for one.
  expect(readAiSettings(FULL).wrong).toEqual([]);
});

test.each(['gemini', 'cloudflare'])(
  'people’s words are kept from a service whose terms do not allow it, also when a setting names it: %s',
  (name) => {
    for (const AI_FOR_PEOPLE of [name, `groq, ${name}`]) {
      const { settings, wrong } = readAiSettings({ ...FULL, AI_FOR_PEOPLE });
      expect(wrong).toEqual(['AI_FOR_PEOPLE']);
      expect(settings.forPeople).toEqual(AI_FOR_PEOPLE.startsWith('groq') ? ['groq'] : []);
    }
    // Nor by settings that somebody made by hand.
    const made = { ...readAiSettings({ ...FULL, ...CLOUD }).settings, forPeople: ['groq', name] } as AiSettings;
    const link = { provider: name, model: 'm' } as Link;
    expect(leftOutForPeople({ ...made, chains: { ...made.chains, patient: [link] } }, ['patient'])).toEqual([name]);
  },
);
