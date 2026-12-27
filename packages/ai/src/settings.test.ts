import { expect, test } from 'vitest';
import { leftOutForPeople, readAiSettings } from './settings.ts';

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

test('a person’s words go to Groq only, until a setting names another one', () => {
  const { settings } = readAiSettings(FULL);
  expect(settings.forPeople).toEqual(['groq']);
  expect(leftOutForPeople(settings, ['listener', 'patient'])).toEqual(['gemini']);
  const both = readAiSettings({ ...FULL, AI_FOR_PEOPLE: 'groq, gemini' }).settings;
  expect(leftOutForPeople(both, ['listener', 'patient'])).toEqual([]);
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
