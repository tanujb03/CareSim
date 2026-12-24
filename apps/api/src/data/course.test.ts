import { afterAll, expect, test } from 'vitest';
import { newId } from '../ids.ts';
import { testDatabase } from '../test/server.ts';
import { addCourse, asFramework, CourseFile, readCourse } from './course.ts';
import { migrate } from './migrations.ts';

const { db, close } = await testDatabase();
await migrate(db);
afterAll(() => close());

const course = readCourse();
const criteria = course.units.flatMap((unit) => unit.criteria.map((one) => ({ ...one, unit })));

test('every criterion has a source page, its number and the words of the PDF', () => {
  // Counted in the PDF: unit by unit, in its order.
  expect(course.units.map((unit) => [unit.title.split(':')[0], unit.criteria.length])).toEqual([
    ['HSS/N6006', 33],
    ['HSS/N6007', 9],
    ['HSS/N6008', 28],
    ['HSS/N6009', 7],
    ['HSS/N9622', 10],
    ['DGT/VSQ/N0101', 21],
    ['HSS/N6005', 12],
    ['HSS/N6010', 10],
  ]);
  for (const { units } of [course])
    for (const { title, page, criteria } of units) {
      expect(
        criteria.map(({ number }) => number),
        title,
      ).toEqual(criteria.map((_, i) => `PC${i + 1}`));
      // The criteria of a unit stand on its first page and the one after it.
      for (const one of criteria) expect([page, page + 1], `${title} ${one.number}`).toContain(one.page);
    }
  // Joined letters of the PDF, and what copying leaves behind at the end of a line.
  for (const { text, number, unit } of criteria)
    expect(text, `${unit.title} ${number}`).not.toMatch(/[\ufb00-\ufb06\u00ad]| {2}|^\s|\s$|\n|- /);
  expect(new Set([course.id, ...course.units.map(({ id }) => id), ...criteria.map(({ id }) => id)]).size).toBe(139);
});

test('a criterion without a source page is refused', () => {
  const [unit] = course.units;
  if (!unit) throw new Error('no unit');
  const with1 = (criterion: object) => ({ ...course, units: [{ ...unit, criteria: [criterion] }] });
  const [first] = unit.criteria;
  expect(CourseFile.safeParse(with1({ ...first })).success).toBe(true);
  const { page: _, ...noPage } = first ?? { page: 1 };
  expect(CourseFile.safeParse(with1(noPage)).success).toBe(false);
  expect(CourseFile.safeParse(with1({ ...first, page: 0 })).success).toBe(false);
});

test('the course is added once. One without units is filled, and keeps the ID that batches name', async () => {
  const courses = db.collection<{ _id: string }>('frameworks');
  const { id, ...content } = asFramework(course);
  expect(content.units[0]?.criteria[3]?.text).toBe(
    'PC4. promote handwashing for self and others before initiating any task',
  );
  expect([await addCourse(db), await addCourse(db)]).toEqual([1, 0]);
  expect(await courses.find().toArray()).toEqual([{ _id: id, ...content }]);

  await courses.deleteMany({});
  const older = { _id: newId(), code: course.code, version: course.version };
  await courses.insertOne(older);
  expect([await addCourse(db), await addCourse(db)]).toEqual([1, 0]);
  expect(await courses.find().toArray()).toEqual([{ ...older, ...content }]);
});
