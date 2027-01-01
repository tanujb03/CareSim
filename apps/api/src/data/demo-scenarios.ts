import type { Db } from 'mongodb';
import type { Doc } from './demo.ts';
import { idOf } from './demo.ts';
import { guestScenario, scenarioDocs } from './guest-centre.ts';
import { fingerprint } from './repository.ts';

const AT = 1;
const NAMES = ['bath', 'tablet', 'floor'];
const MADE = new Date('2026-12-20T06:00:00.000Z');

/**
 * The three scenarios of the folder "content", open to the trainees of the first demo centre, as if Kavita had written
 * them. Without one, a trainer has nothing to set and no example to begin with. Only what is missing is added, and what
 * is published is never changed (INV-04). Gives how many documents are new.
 */
export async function addDemoScenarios(db: Db): Promise<number> {
  const centreId = idOf(AT, 'centre');
  const kavita = await db.collection<Doc>('users').findOne({ login: 'kavita@example.org' });
  if (!kavita) throw new Error('The demo centre comes first');
  const stamp = { centreId, changedBy: kavita._id };
  let added = 0;
  const add = async (name: string, { _id, ...doc }: Doc) => {
    const saved = await db.collection<Doc>(name).updateOne({ _id }, { $setOnInsert: doc }, { upsert: true });
    added += saved.upsertedCount;
  };
  for (const [i, name] of NAMES.entries()) {
    const { content, goals } = guestScenario(name, AT);
    const ids = { scenarioId: idOf(AT, 'scenario', i + 1), versionId: idOf(AT, 'version', i * 1000 + 1) };
    // What publishing keeps as well (versions.ts): the words of the goals as they were then.
    const kept = {
      fingerprint: fingerprint(content),
      goalWording: Object.fromEntries(goals.map(({ id, text }) => [id, text])),
    };
    const open = { status: 'published' as const, findings: [], ...kept };
    const { scenario, version } = scenarioDocs(content, ids, { n: 1, at: MADE }, open);
    const byKavita = { ...stamp, authorId: kavita._id };
    await add('scenarios', { ...scenario, ...byKavita });
    await add('scenarioVersions', { ...version, ...byKavita, writerIds: [kavita._id] });
    for (const { id, text } of goals)
      await add('goals', { _id: id, ...stamp, rev: 0, changedAt: MADE, text, criterionIds: [], active: true });
  }
  return added;
}
