import type { AssignmentDoc } from '../../data/collections.ts';
import { wrongField } from '../../http/errors.ts';

export type Settings = Pick<
  AssignmentDoc,
  | 'batchId'
  | 'mode'
  | 'languages'
  | 'inputs'
  | 'due'
  | 'limit'
  | 'camera'
  | 'supervised'
  | 'hints'
  | 'recipients'
  | 'exceptions'
>;
type Asked = { readonly [K in 'limit' | 'camera' | 'supervised' | 'hints' | 'exceptions']?: unknown } & {
  readonly exceptions?: readonly { readonly limit?: number | undefined }[] | undefined;
};

/** SDD 5.4: tries, the camera and a class code belong to independent visits, and hints to guided ones. */
export function mustFitTheKind(mode: Settings['mode'], asked: Asked): void {
  if (mode === 'independent') {
    if (asked.hints === true) throw wrongField('hints', 'only_guided');
    return;
  }
  if (asked.limit !== undefined && asked.limit !== null) throw wrongField('limit', 'only_independent');
  if (asked.camera !== undefined && asked.camera !== 'off') throw wrongField('camera', 'only_independent');
  if (asked.supervised === true) throw wrongField('supervised', 'only_independent');
  const i = asked.exceptions?.findIndex(({ limit }) => limit !== undefined) ?? -1;
  if (i !== -1) throw wrongField(`exceptions.${i}.limit`, 'only_independent');
}

/**
 * The settings as they are saved. An independent visit always says how many tries there are (SDD 5.4), because without
 * a number anybody could start it any number of times. What another kind had before it was changed is left behind.
 * An exception is only ever more than what everybody has. Once everybody has as much, there is none.
 */
export function settle(given: Settings, centreLimit: number): Settings {
  const { limit: asked, exceptions = [], ...rest } = given;
  const isIndependent = given.mode === 'independent';
  const limit = isIndependent ? (asked ?? centreLimit) : undefined;
  const left = exceptions.flatMap(({ traineeId, ...own }) => {
    const due = own.due !== undefined && own.due > given.due ? { due: own.due } : {};
    const more = limit !== undefined && own.limit !== undefined && own.limit > limit ? { limit: own.limit } : {};
    return 'due' in due || 'limit' in more ? [{ traineeId, ...due, ...more }] : [];
  });
  return {
    ...rest,
    ...(isIndependent ? { hints: false } : { camera: 'off' as const, supervised: false }),
    ...(limit === undefined ? {} : { limit }),
    exceptions: left,
  };
}

/** What one person has: their own exception, or what everybody has. */
export function ownSettings(
  { due, limit, exceptions = [] }: Pick<Settings, 'due' | 'limit' | 'exceptions'>,
  userId: string,
) {
  const own = exceptions.find(({ traineeId }) => traineeId === userId);
  const tries = own?.limit ?? limit;
  return { due: own?.due ?? due, ...(tries === undefined ? {} : { limit: tries }) };
}
