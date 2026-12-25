import { readFileSync } from 'node:fs';
import { CHECKS } from '@caresim/engine';
import { expect, test } from 'vitest';

test('every check has the code, the sentence and the level of the design, section 8', () => {
  const design = readFileSync(new URL('../../docs/02-system-design.md', import.meta.url), 'utf8');
  const section = design.split(/^## /m).find((part) => part.startsWith('8. Scenario checker')) ?? '';
  // Some levels say more after a semicolon: "Warning; that language stays off".
  const rows = [...section.matchAll(/^\| (CHK-\d+) \| (.+) \| (Error|Warning)(?:;[^|]*)? \|$/gm)];
  const table = rows.map(([, code, sentence, level]) => [code, sentence, level?.toLowerCase()]);
  // A row that the line above cannot read must not go missing quietly.
  expect(table).toHaveLength(section.match(/^\| CHK-/gm)?.length ?? 0);

  // The size limit has no row: its sentence is the one of the screen "Studio: the checker".
  const { TOO_COMPLEX, ...checks } = CHECKS;
  expect(Object.entries(checks).map(([code, { sentence, level }]) => [code, sentence, level])).toEqual(table);
  expect(TOO_COMPLEX.level).toBe('error');
});
