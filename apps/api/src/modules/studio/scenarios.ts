import type { CreateScenario, ListScenarios, Scenario, ScenarioContent } from '@caresim/contracts';
import type { ClientSession, Filter } from 'mongodb';
import type { z } from 'zod';
import type { ScenarioDoc, VersionDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes, type Scope } from '../../data/scope.ts';
import { ApiError } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import type { StudioParts } from './service.ts';
import { newVersion, summaryOf } from './versions.ts';
import { createViews } from './view.ts';

type CentreScope = Scope<'centre'>;

/** Trust is always there (SDD 6). It starts in the middle, until the author chooses. */
const EMPTY: ScenarioContent = {
  meta: { topics: [], safetyCritical: false },
  vars: [{ id: 'trust', start: 5 }],
  ...{ criteria: [], characters: [], facts: [], stages: [], events: [], rules: [], endings: [] },
  ...{ rubric: [], perception: [], hints: [], text: {} },
};

/** The same scenario under a new title. A title in a language that the new one does not name would be the old one. */
function titled(content: ScenarioContent, title: Record<string, string>): ScenarioContent {
  const languages = [...new Set([...Object.keys(content.text), ...Object.keys(title)])];
  const text = languages.map((language) => {
    const { title: _, ...words } = content.text[language] ?? {};
    const own = title[language];
    return [language, own === undefined ? words : { ...words, title: own }];
  });
  return { ...content, text: Object.fromEntries(text) };
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createScenarios({ client, db }: StudioParts) {
  const scopes = createScopes(db);
  const [scenarios, versions] = [scoped(db, 'scenarios'), scoped(db, 'scenarioVersions')];
  const views = createViews(db);
  const shown = async (caller: Session, doc: ScenarioDoc): Promise<Scenario> => {
    const [scenario] = await views.scenarios(caller, [doc]);
    if (!scenario) throw new ApiError('NOT_FOUND');
    return scenario;
  };

  /** A copy goes the same way to a reviewer as what it was copied from, whatever its author changes in it. */
  async function isAboutSafety(source: VersionDoc | '' | undefined, scope: CentreScope, session: ClientSession) {
    if (!source) return false;
    if (source.content.meta.safetyCritical) return true;
    return (await scenarios.get(scope, source.scenarioId, { session })).wasCritical;
  }

  return {
    async list(caller: Session, { status, criterionId, q, limit, cursor }: z.infer<typeof ListScenarios>) {
      const typed = q?.replaceAll('\0', '').trim();
      const asks: Filter<ScenarioDoc>[] = [
        status ? { 'versions.status': status } : {},
        criterionId ? { criterionIds: criterionId } : {},
        // In every language: the title is a small object with one wording for each.
        typed
          ? {
              $expr: {
                $anyElementTrue: {
                  $map: {
                    input: { $objectToArray: '$title' },
                    in: { $regexMatch: { input: '$$this.v', regex: literal(typed), options: 'i' } },
                  },
                },
              },
            }
          : {},
      ];
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await scenarios.page(scopes.centre(caller), { $and: asks }, page);
      return { items: await views.scenarios(caller, items), ...(next === undefined ? {} : { next }) };
    },

    get: async (caller: Session, id: string) => shown(caller, await scenarios.get(scopes.centre(caller), id)),

    /** With its first draft. A copy keeps who wrote it, so they cannot approve it here either. */
    create: async (caller: Session, { id, title, copyFrom }: z.infer<typeof CreateScenario>, audit: AuditOfCall) => {
      const made = await together(client, async (session) => {
        const scope = scopes.centre(caller);
        const source = copyFrom && (await versions.find(scope, { _id: copyFrom }, { session }));
        const content = titled(source ? source.content : EMPTY, title);
        const first = newVersion(caller, { scenarioId: id, n: 1, content, writerIds: source ? source.writerIds : [] });
        const given = { _id: id, title, ...(copyFrom ? { copyFrom } : {}) };
        const extra = {
          ...summaryOf([], { ...first, changedAt: new Date(0) }, title),
          ...{ authorId: caller.userId, lastNumber: 1, wasCritical: await isAboutSafety(source, scope, session) },
        };
        const { doc, isNew } = await scenarios.create(scope, given, extra, { session });
        if (!isNew) {
          audit.nothingChanged();
          return doc;
        }
        if (copyFrom && !source) throw new ApiError('NOT_FOUND');
        const { doc: version } = await versions.create(scope, first, {}, { session });
        const after = { title, version: 1, status: 'draft', ...(copyFrom ? { copyFrom } : {}) };
        await audit.record({ target: { kind: 'scenario', id }, after }, { session });
        return scenarios.note(scope, id, summaryOf([], version, title), { session });
      });
      return shown(caller, made);
    },
  };
}
