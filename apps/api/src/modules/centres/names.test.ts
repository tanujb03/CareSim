import { expect, test } from 'vitest';
import { nameKey } from './names.ts';

// One name, as people write it.
test.each([
  ['Joshi', 'जोशी', 'joshi', 'JOSHI', 'જોશી'],
  ['Asha', 'आशा', 'Aasha'],
  ['Pawar', 'पवार', 'Pavar'],
  ['Deshmukh', 'देशमुख'],
  ['Kavita', 'कविता', 'Kavitha'],
  ['Joglekar', 'जोगळेकर'],
  ['Shaikh', 'शेख', 'Sheikh', 'Shaik'],
  ['Imran', 'इमरान'],
  ['Farhan', 'फरहान'],
  ['Kiran', 'किरण'],
  ['Jadhav', 'जाधव'],
  ['Meena', 'मीना', 'Mina'],
  ['Pooja', 'पूजा', 'Puja'],
  ['Naik', 'नाईक', 'नाइक'],
  ['Rao', 'राव', 'Rav'],
  ['Kulkarni', 'कुलकर्णी'],
  ['Qureshi', 'कुरेशी', 'Kureshi'],
  ['Kamble', 'कांबळे'],
  ['Shinde', 'शिंदे'],
  ['Sawant', 'सावंत', 'Savant'],
  ['Chaudhari', 'चौधरी', 'Chaudhary', 'Choudhary'],
  ['Laxmi', 'लक्ष्मी', 'Lakshmi'],
  ['Krishna', 'कृष्णा', 'Krushna'],
  ['Dnyaneshwar', 'ज्ञानेश्वर', 'Gyaneshwar'],
  ['Singh', 'सिंह', 'सिंघ'],
  ['Aditya', 'आदित्य'],
  ['Sanjay', 'संजय'],
  ['Azad', 'आज़ाद'],
  ['Neha', 'नेहा', 'નેહા'],
  ['Rohit', 'रोहित'],
  ['Naeem', 'नईम', 'Naim'],
])('%s and its other spellings have one key', (name, ...others) => {
  for (const other of others) expect(nameKey(other), other).toBe(nameKey(name));
});

test('different names stay different', () => {
  const names = [
    'Asha',
    'Usha',
    'Neha',
    'Joshi',
    'Shinde',
    'Kale',
    'Kulkarni',
    'Meena',
    'Mohan',
    'Rohit',
    'Rahul',
    'Rao',
  ];
  expect(new Set(names.map(nameKey)).size).toBe(names.length);
});

test('every word counts, and a script we cannot read is kept as it is', () => {
  expect(nameKey('  आशा   पवार ')).toBe(nameKey('Asha Pawar'));
  expect(nameKey('O’Neil-Joshi').split(' ')).toContain(nameKey('जोशी'));
  expect(nameKey('عائشہ')).not.toBe('');
  expect(nameKey('…')).toBe('');
});
