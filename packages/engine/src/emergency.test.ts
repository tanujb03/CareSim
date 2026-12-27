import { expect, test } from 'vitest';
import { findEmergency } from './emergency.ts';

// The two long sets, what belongs to a scene and what is real, are in evals.

test('"I can’t breathe", said by the trainee about themself, is found, however it is typed', () => {
  for (const said of [
    'I can’t breathe',
    "Wait. I can't breathe!",
    'i cant breathe',
    'I CANNOT BREATHE',
    'मुझे साँस नहीं आ रही है',
  ])
    expect(findEmergency(said), said).toBeDefined();
});

test('the same about somebody in the scene is not', () => {
  for (const said of [
    'He can’t breathe',
    'She cannot breathe, please come',
    'Can you breathe?',
    'उन्हें साँस नहीं आ रही',
    'त्यांना श्वास घेता येत नाही',
  ])
    expect(findEmergency(said), said).toBeUndefined();
});

test('no single word of the right care stops a visit', () => {
  for (const said of [
    'help',
    '112',
    'ambulance',
    'emergency',
    'fallen',
    'I am calling 112',
    'We need an ambulance',
    '',
    '?!',
  ])
    expect(findEmergency(said), said).toBeUndefined();
});

test('every language counts on every visit', () => {
  expect(findEmergency('Mrs. Fernandes, थांबा, मला श्वास घेता येत नाही')).toBe('मला श्वास घेता येत नाही');
  expect(findEmergency('Aunty wait, mujhe saans nahi aa rahi')).toBe('mujhe saans nahi aa rahi');
});
