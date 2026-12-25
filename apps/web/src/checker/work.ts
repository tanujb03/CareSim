import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { checkInSteps } from '@caresim/engine';

/** Each report makes the page draw again. More of them than an eye can follow would only make it stutter. */
const REPORTS_A_SECOND = 10;

/** What the worker does. Apart from the worker itself, so that a test can run it without one. */
export const checkerWork = {
  check(
    content: ScenarioContent,
    approved: readonly string[],
    onProgress: (situations: number) => void | Promise<void>,
  ): CheckReport {
    const start = performance.now();
    const work = checkInSteps(content, approved);
    let step = work.next();
    let reports = 0;
    for (; !step.done; step = work.next()) {
      if ((performance.now() - start) * REPORTS_A_SECOND < reports * 1000) continue;
      reports++;
      onProgress(step.value);
    }
    return { ...step.value, ms: Math.round(performance.now() - start) };
  },
};
