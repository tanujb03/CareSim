import { readFileSync } from 'node:fs';
import { Day, Framework, Id, LIMITS, words } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { ScopedDocs } from './collections.ts';

/** The page of the official PDF that says it. Nothing without one is a criterion of the course. */
const page = z.int().min(1);
/** The course as it was copied. Its file is data; this is the only place that reads it. */
export const CourseFile = z.strictObject({
  about: z.string(),
  id: Id,
  code: z.string(),
  version: z.string(),
  sourceUrl: z.url({ protocol: /^https$/ }),
  /** Of the PDF that was read, so that anybody can see whether the official one has changed since. */
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  checkedOn: Day,
  units: z.array(
    z.strictObject({
      id: Id,
      title: words(LIMITS.courseTitle),
      page,
      criteria: z.array(
        z.strictObject({ id: Id, number: z.string().regex(/^PC\d+$/), page, text: words(LIMITS.courseText) }),
      ),
    }),
  ),
});
export type CourseFile = z.infer<typeof CourseFile>;

export const readCourse = (): CourseFile =>
  CourseFile.parse(
    JSON.parse(readFileSync(new URL('../../../../content/frameworks/hss-q6002-2.0.json', import.meta.url), 'utf8')),
  );

/** As the contract has it. A criterion begins with its official number, as in the PDF: "PC4. promote …". */
export const asFramework = ({ id, code, version, sourceUrl, checkedOn, units }: CourseFile): Framework =>
  Framework.parse({
    ...{ id, code, version, sourceUrl, checkedOn },
    units: units.map(({ id, title, criteria }) => ({
      ...{ id, title },
      criteria: criteria.map(({ id, number, text }) => ({ id, text: `${number}. ${text}` })),
    })),
  });

/**
 * Puts the official course in the database, unless it is there. A document made before the course had its units gets
 * them, and keeps its ID, because batches name it. Gives how many documents are new or were filled.
 */
export async function addCourse(db: Db): Promise<number> {
  const { id, code, version, ...content } = asFramework(readCourse());
  const courses = db.collection<ScopedDocs['frameworks']>('frameworks');
  const same = { code, version };
  const made = await courses.updateOne(same, { $setOnInsert: { _id: id, ...content } }, { upsert: true });
  const filled = await courses.updateOne({ ...same, units: { $exists: false } }, { $set: content });
  return made.upsertedCount + filled.modifiedCount;
}
