import type { LibraryItem, ListLibrary } from '@caresim/contracts';
import { errorText } from '@caresim/lang';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import { aheadOf } from '../../ahead.ts';
import type { AttemptDoc, VersionDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session, SignIn } from '../../http/session.ts';
import { readableIn } from '../../readable.ts';
import { isOpen } from './attempts.ts';
import { freeKey, type Start, WERE_OPEN } from './start.ts';
import { lineIn, titleIn, titlesOf } from './view.ts';

/** From the best to the worst. */
const BEST: readonly NonNullable<AttemptDoc['endedAs']>[] = ['good', 'partial', 'poor', 'safety'];

/** What there is to practise on one's own: the live version of each scenario, and why a door is closed. */
export function createLibrary(
  db: Db,
  { offered, liveOf, isClosedFor }: Pick<Start, 'offered' | 'liveOf' | 'isClosedFor'>,
) {
  const scopes = createScopes(db);
  const versions = scoped(db, 'scenarioVersions');
  const attempts = scoped(db, 'attempts');

  async function whyClosed(caller: Session, { language }: SignIn, version: VersionDoc): Promise<string | undefined> {
    if (version.status === 'suspended') return errorText('SCENARIO_SUSPENDED', language);
    return (await isClosedFor(caller, version.scenarioId)) ? errorText('PRACTICE_CLOSED', language) : undefined;
  }

  return async function list(
    caller: Session,
    signIn: SignIn,
    { language, criterionId, limit, cursor }: z.infer<typeof ListLibrary>,
  ) {
    const seen = await versions.list(scopes.centre(caller), { status: { $in: [...WERE_OPEN] } });
    const languages = await offered(caller);
    const live = [...new Set(seen.map(({ scenarioId }) => scenarioId))]
      .flatMap((id) => liveOf(seen.filter(({ scenarioId }) => scenarioId === id)) ?? [])
      .filter(({ status }) => status !== 'retired')
      .filter((version) => language === undefined || languages(version).includes(language))
      .filter(({ content }) => criterionId === undefined || content.criteria.some(({ id }) => id === criterionId))
      // The newest first, as in every list (API 1).
      .toSorted((a, b) => (a.scenarioId < b.scenarioId ? 1 : -1))
      .filter(({ scenarioId }) => cursor === undefined || scenarioId < cursor);
    const page = live.slice(0, limit);
    const mine = await attempts.list(scopes.self(caller), {
      scenarioId: { $in: page.map(({ scenarioId }) => scenarioId) },
      endedAs: { $exists: true },
      kind: { $ne: 'preview' }, // Trying a version is no practice.
    });
    const begun = await attempts.list(scopes.self(caller), {
      openKey: { $in: page.map(({ scenarioId }) => freeKey(caller, scenarioId)) },
    });
    const isInside = (id: string) => begun.some((one) => one.scenarioId === id && isOpen(one));
    const items = await Promise.all(
      page.map(async (version): Promise<LibraryItem> => {
        const { scenarioId, content } = version;
        const offeredIn = languages(version);
        const reads = readableIn(language ?? signIn.language, offeredIn);
        // Whoever is inside a paused scenario may finish (SDD 5.1). This door is the only way back to that visit.
        const mayFinish = version.status === 'suspended' && isInside(scenarioId);
        const why = mayFinish ? undefined : await whyClosed(caller, signIn, version);
        const note = lineIn(content, reads, (words) => words.contentNote);
        const myBest = BEST.find((kind) => mine.some((one) => one.scenarioId === scenarioId && one.endedAs === kind));
        return {
          ...{ scenarioId, title: titleIn(titlesOf(content), reads), languages: offeredIn },
          briefing: lineIn(content, reads, (words) => words.briefing),
          ...(note === '' ? {} : { contentNote: note }),
          open: why === undefined,
          ...(why === undefined ? {} : { whyClosed: why }),
          ...(myBest ? { myBest } : {}),
          ...aheadOf(version, reads),
        };
      }),
    );
    const last = page.at(-1);
    return { items, ...(live.length > limit && last ? { next: last.scenarioId } : {}) };
  };
}
