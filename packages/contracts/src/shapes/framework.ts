import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { Day, Id, line, listOf, Ref, rev, text, words } from './common.ts';

const title = words(LIMITS.courseTitle);

/** Official criteria. Copied, never edited or generated. */
export const Framework = z.strictObject({
  id: Id,
  code: words(LIMITS.name),
  version: words(LIMITS.name),
  title: title.optional(),
  sourceUrl: z.url({ protocol: /^https?$/ }),
  checkedOn: Day,
  units: z
    .array(
      z.strictObject({
        id: Id,
        title,
        criteria: z
          .array(z.strictObject({ id: Id, text: words(LIMITS.courseText) }))
          .min(1)
          .max(LIMITS.criteriaPerUnit),
      }),
    )
    .min(1)
    .max(LIMITS.units),
});
export type Framework = z.infer<typeof Framework>;
export const FrameworkSummary = Framework.omit({ units: true });

export const Goal = z.strictObject({
  id: Id,
  rev,
  text: text(LIMITS.goal),
  criterionIds: z.array(Id),
  active: z.boolean(),
  addedByCentre: z.literal(true),
});
export type Goal = z.infer<typeof Goal>;
export const CreateGoal = Goal.pick({ id: true, text: true, criterionIds: true });
export const UpdateGoal = Goal.pick({ text: true, criterionIds: true, active: true }).partial().extend({ rev });

export const AskCoverage = z.strictObject({ frameworkId: Id });
export const Coverage = listOf(z.strictObject({ criterionId: Id, text: line, scenarios: z.array(Ref) }));
