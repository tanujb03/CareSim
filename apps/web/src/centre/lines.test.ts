import { InvitePeople } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { newId } from '../api/new-id.ts';
import { cleanName, nameProblem, readLines } from './lines.ts';

const names = (text: string) => readLines(text, false).map(({ name }) => name);
const problems = (text: string, staff = false) =>
  readLines(text, staff).flatMap(({ n, problem }) => (problem ? [[n, problem]] : []));

test('a list from a phone message or a spreadsheet: numbers, bullets, empty lines and spaces go', () => {
  expect(
    names(
      '1. आशा पवार\n2) फरहान अली\n\n३. सना कुरेशी\n- Rohit More\n• Pooja  Naik \r\n4\tNeha Joglekar\t\n"Imran Shaikh",',
    ),
  ).toEqual(['आशा पवार', 'फरहान अली', 'सना कुरेशी', 'Rohit More', 'Pooja Naik', 'Neha Joglekar', 'Imran Shaikh']);
  expect(names(' \n\n')).toEqual([]);
});

test('the letters of a Marathi name stay as they are, with the joiner that some need', () => {
  expect(names('\u200eसूर्‍याजी म्हात्रे\u200b')).toEqual(['सूर्‍याजी म्हात्रे']);
  // Two ways of writing the same letter become one.
  expect(names('\u0905\u0945लिस डिसोझा')).toEqual(['\u0972लिस डिसोझा']);
  expect(names('\u0928\u093c')).toEqual(['\u0928\u093c'.normalize('NFC')]);
});

test('a wrong line is found, by the number that the person sees', () => {
  expect(problems(`आशा पवार\n\nफरहान अली 9822012345\nasha@example.org\n---\n${'अ'.repeat(101)}`)).toEqual([
    [3, 'digits'],
    [4, 'emailAsName'],
    [5, 'notAName'],
    [6, 'tooLong'],
  ]);
  expect(problems("D'Souza, Maria\nएस. के. राव\nAnn-Marie Pinto")).toEqual([]);
});

test('staff: an email address, with a name in any place, or one made from it', () => {
  const text =
    'Rajesh Kale, rajesh@example.org\nneha.joglekar@example.org\nमीरा कुलकर्णी <Meera@example.org>\nb@example.org\tBina Rao';
  expect(readLines(text, true).map(({ name, email }) => [name, email])).toEqual([
    ['Rajesh Kale', 'rajesh@example.org'],
    ['Neha Joglekar', 'neha.joglekar@example.org'],
    ['मीरा कुलकर्णी', 'Meera@example.org'],
    ['Bina Rao', 'b@example.org'],
  ]);
  expect(problems('Rajesh Kale\nrajesh@example\na@example.org\nA@example.org', true)).toEqual([
    [1, 'notAnEmail'],
    [2, 'notAnEmail'],
    [4, 'twice'],
  ]);
});

test('what is read fits the API, and the IDs made here sort by time', async () => {
  const people = readLines('आशा पवार\nSana Qureshi', false).map(({ name }) => ({
    id: newId(),
    name,
    roles: ['trainee'],
  }));
  const staff = readLines('12@example.org', true).map(({ name, email }) => ({
    id: newId(),
    name,
    email,
    roles: ['trainer'],
  }));
  expect(InvitePeople.safeParse({ people: [...people, ...staff] }).error).toBeUndefined();
  const first = newId();
  await new Promise((done) => setTimeout(done, 5));
  expect(newId() > first).toBe(true);
});

test('one name, for correcting it: cleaned like a line, and only what is certainly wrong is refused', () => {
  expect(cleanName(' \u200eAsha   Pawar, ')).toBe('Asha Pawar');
  expect(cleanName('सूर्\u200dयाजी म्हात्रे')).toBe('सूर्\u200dयाजी म्हात्रे');
  const problems = ['Asha Pawar', 'आशा', '', '-', 'Asha 2', 'asha@example.org', 'a'.repeat(101)].map(nameProblem);
  expect(problems).toEqual([undefined, undefined, 'notAName', 'notAName', 'digits', 'emailAsName', 'tooLong']);
});
