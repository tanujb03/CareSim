import { expect, test } from 'vitest';
import { createCover } from './cover.ts';
import { createPrivateWords } from './private-words.ts';

const ID = '0193f2a0-1111-7abc-8def-012345678901';
function known(...answers: unknown[]) {
  const words = createPrivateWords();
  for (const answer of answers) words.learn(answer);
  return { words, ...createCover(words) };
}
const PEOPLE = {
  items: [
    { id: ID, name: 'Asha Pawar', login: 'SHAKTI-0417', batches: [{ id: ID, name: 'Night class' }] },
    { id: ID, name: 'Om Kale', email: 'om@example.org', batches: [{ id: ID, name: 'Batch 3' }] },
    { id: ID, name: 'आशा पवार', login: 'SHAKTI-0418', batches: [] },
  ],
};

test('a name is kept back word by word, so its parts still belong together, and it comes back as it was', () => {
  const { cover, open } = known(PEOPLE);
  const text = 'Move Asha to Night class. Asha Pawar, asha’s batch, and PAWAR';
  const covered = cover(text);
  expect(covered).toBe('Move [name 1] to [group 1]. [name 1] [name 2], [name 1]’s batch, and [name 2]');
  expect(open('Which [name 1]? [name 9] is not known')).toBe('Which Asha? [name 9] is not known');
});

test('the trainers who can read a visit are only a list of names, and are kept back too', () => {
  const { cover } = known({ items: [{ title: 'The bath', trainers: ['Kavita Pawar'] }] });
  expect(cover('Kavita Pawar can read this visit')).toBe('[name 1] [name 2] can read this visit');
});

test('IDs, sign-in IDs, emails and long numbers are kept back, also inside the name of a control', () => {
  const { cover, coverId, open } = known({ name: 'Rohit More' });
  expect(coverId(`people.more.${ID}`)).toBe('people.more.id-1');
  expect(open('people.more.id-1')).toBe(`people.more.${ID}`);
  expect(open('id-1 but not id-12, nor paid-1')).toBe(`${ID} but not id-12, nor paid-1`);
  expect(cover('SHAKTI-0417, om@example.org. Call 98200 12345')).toBe('[login 1], [email 1]. Call •••••');
  expect(cover('activity.from.calendar.2026-12-25')).toBe('activity.from.calendar.2026-12-25');
});

test('Hindi and Marathi endings stand right behind a name, and other words stay whole', () => {
  const { cover } = known(PEOPLE);
  expect(cover('आशाला बॅचमध्ये हलवा, निराशा नको')).toBe('[name 1]ला बॅचमध्ये हलवा, निराशा नको');
  expect(cover('Some om, Om, from Home')).toBe('Some om, [name 2], from Home');
});

test('names are found however deep they are: trainers, the log, the centre, and what went wrong', () => {
  const { words } = known(
    { items: [{ actor: { id: ID, name: 'Kavita Rao' }, target: { kind: 'batch', id: ID }, after: { name: 'Dawn' } }] },
    { name: 'Neha', active: { id: ID, centre: 'Shakti Training Centre' } },
    { batches: [{ id: ID, name: 'Dusk' }] },
    { id: ID, name: 'Evening', framework: { code: 'HSS/Q6002' }, trainers: [{ id: ID, name: 'Ila' }] },
    { id: ID, name: 'Nirmal Care', code: 'NIRMAL', keepMonths: 6 },
    { items: [{ scenarios: [{ id: ID, name: 'The bath' }] }] },
    null,
    'text',
  );
  expect([...words.people]).toEqual(['Kavita Rao', 'Neha', 'Ila']);
  expect([...words.groups]).toEqual(['Dawn', 'Shakti Training Centre', 'Dusk', 'Evening', 'Nirmal Care', 'NIRMAL']);
});

test('typed names count while they stand there, and after somebody has left none is known', () => {
  const { words, cover, typed } = known(PEOPLE);
  typed({ people: ['Rohit More'], groups: [] });
  expect(cover('Line 2, Rohit More: twice')).toBe('Line 2, [name 1] [name 2]: twice');
  typed({ people: [], groups: [] });
  expect(cover('Rohit')).toBe('Rohit');
  words.forget();
  expect(cover('Asha')).toBe('Asha');
});

test('what a person asks may come close to one batch. If two fit, their words stay', () => {
  const { coverRequest, open } = known({
    batches: ['Night class', 'Evening class 1', 'Evening class 2', 'Batch 3'].map((name) => ({ id: ID, name })),
  });
  expect(coverRequest('Put them in the night batch')).toBe('Put them in the [group 1]');
  expect(open('Into [group 1]?')).toBe('Into Night class?');
  expect(coverRequest('Put them in the evening class')).toBe('Put them in the evening class');
  expect(coverRequest('batch 3, please, for 3 people')).toBe('[group 2], please, for 3 people');
  expect(coverRequest('class 3')).toBe('[group 2]');
});

test('endings right behind a name, in either script, do not hide it', () => {
  const { cover } = known(PEOPLE);
  expect(cover('Ashala hi batch dya, Pawarko, Ashaला')).toBe('[name 1]la hi batch dya, [name 2]ko, [name 1]ला');
  // Longer words that only begin like a name are other words.
  expect(cover('Ashamed, Kaleidoscope')).toBe('Ashamed, Kaleidoscope');
});

test('a group whose name is drawn in two pieces is one group', () => {
  const { cover } = known(PEOPLE);
  expect(cover('Night\nclass')).toBe('[group 1]');
});

test('somebody asks in the other script than the page is in', () => {
  const { coverRequest, cover, open } = known({
    people: ['Asha Pawar', 'Vinod Joshi', 'Kala Rane'].map((name) => ({ name })),
  });
  cover('Asha Pawar, Vinod Joshi');
  expect(coverRequest('आशाला रात्रीच्या बॅचमध्ये हलवा')).toBe('[name 1]ला रात्रीच्या बॅचमध्ये हलवा');
  expect(coverRequest('विनोद जोशी को कल तक')).toBe('[name 3] [name 4] को कल तक');
  expect(open('[name 1]?')).toBe('Asha?');
  const other = known({ people: [{ name: 'आशा पवार' }] });
  expect(other.coverRequest('Move Asha as soon as possible, and Pawarko too')).toBe(
    'Move [name 1] as soon as possible, and [name 2]ko too',
  );
});

test('when somebody else is here, no mark of before opens, and numbers begin again', () => {
  const { words, cover, coverId, open } = known(PEOPLE);
  cover('Asha, Pawar, SHAKTI-0417, om@example.org, Night class');
  coverId(ID);
  words.forget();
  const marks = '[name 1] [name 2] [login 1] [email 1] [group 1] id-1';
  expect(open(marks)).toBe(marks);
  words.learn({ name: 'Usha' });
  expect(cover('Usha')).toBe('[name 1]');
  // The same person in another centre: the names stay hidden, and the old marks are gone.
  words.startAnew();
  expect(open('[name 1]')).toBe('[name 1]');
  expect(cover('Usha')).toBe('[name 1]');
});

test('other spellings of a name that is on the page, forms of address, and names in two parts', () => {
  const names = ['Asha Pawar', 'Kavita Deshmukh', 'Anne-Marie D’Souza', 'कविता राणे', 'Kala Rane'];
  const { coverRequest, cover, open } = known({ people: names.map((name) => ({ name })) });
  const hidden = (text: string) => coverRequest(text).replace(/\[name \d+\]/g, '_');
  expect(hidden('Aasha, Kavitha and Deshmookh')).toBe('_, _ and _');
  expect(hidden('Ashatai, Ashaji, Ashabai')).toBe('_tai, _ji, _bai');
  expect(hidden('कवितेला, Kavitela')).toBe('_ला, _la');
  expect(open(cover('कवितेला'))).toBe('कविताला');
  expect(hidden("Anne, Marie, Souza, D'Souza")).toBe("_, _, _, D'_");
  for (const text of ['I ate a late cake here', 'कल का काम', 'as soon as you can']) expect(hidden(text)).toBe(text);
});

test('the code of a centre is known from its sign-in IDs, and marks that nobody sees hide nothing', () => {
  const { cover, typed } = known(PEOPLE);
  expect(cover('SHAKTI, SHAKTI 0417, SHAKTI0417, December 2026')).toBe(
    '[group 1], [login 1], [login 2], December 2026',
  );
  typed({ people: ['Rohit\u200b More'], groups: [] });
  expect(cover('Line 1, Rohit More: twice')).toBe('Line 1, [name 1] [name 2]: twice');
});
