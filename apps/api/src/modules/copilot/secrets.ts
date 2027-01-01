import type { CopilotScreen } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { tellsUntold } from '../practice/untold.ts';

// Staff read hidden facts on the pages of the studio and of a review, and the Copilot sees what they see. The browser
// keeps those places back already. This is the second lock, for a page that forgets to (INV-01).

const KEPT_BACK = '(private)';
/** Pages that never show a scenario's contents. The names of the centre's own batches could sound like a fact there. */
const WITHOUT_SCENARIOS = /^\/(?:centre|me|messages|sign-in)(?:\/|$)/;

export function createSecrets(db: Db) {
  const scopes = createScopes(db);
  const versions = scoped(db, 'scenarioVersions');

  /** The screen without each line, label and value that has words of a hidden fact of this centre's scenarios. */
  async function keepBack(caller: Session, screen: CopilotScreen): Promise<CopilotScreen> {
    // A trainee's pages never get a fact that is still hidden, and one that they have heard is none any more.
    const isStaff = caller.roles.some((role) => role !== 'trainee');
    if (caller.centreId === undefined || !isStaff || WITHOUT_SCENARIOS.test(screen.page)) return screen;
    const facts = (await versions.some(scopes.centre(caller), {}, ['content'])).flatMap(({ content }) => content.facts);
    const keep = (text: string) => (tellsUntold({ facts }, [], text) ? KEPT_BACK : text);
    return {
      ...screen,
      text: screen.text.split('\n').map(keep).join('\n'),
      controls: screen.controls.map(({ state, ...control }) => ({
        ...control,
        label: keep(control.label),
        state: {
          ...state,
          ...(state.value === undefined ? {} : { value: keep(state.value) }),
          ...(state.why === undefined ? {} : { why: keep(state.why) }),
        },
      })),
    };
  }
  return { keepBack };
}
