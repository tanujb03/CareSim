import type { Control } from '@caresim/ui';
import { addControls, controlOf, type NamedControl } from './list.ts';

// The controls of the scenario studio, by name, as in list.ts. They load with the studio, "@caresim/copilot/studio",
// because every page loads list.ts, and a page must stay under the limit of design section 20.

export const STUDIO = {
  'scenarios.new': { risk: 'safe' },
  'scenarios.search': { route: 'scenarios.list', risk: 'safe' },
  'scenarios.view': { route: 'scenarios.list', risk: 'safe' },
  'scenarios.row': { risk: 'safe' },
  'scenarios.openOne': { risk: 'safe' },
  'scenarios.more': { risk: 'safe' },
  'scenarios.newVersion': { route: 'versions.create', risk: 'change' },
  'scenarios.askPause': { risk: 'safe' },
  'scenarios.askRestore': { risk: 'safe' },
  'scenarios.askRetire': { risk: 'safe' },
  'scenarios.askDiscard': { risk: 'safe' },
  'scenarios.why': { risk: 'change', holds: 'words' },
  'scenarios.pause': { route: 'versions.suspend', path: '/api/v1/scenarios/:id/versions/:n/suspend', risk: 'critical' },
  'scenarios.restore': {
    route: 'versions.restore',
    path: '/api/v1/scenarios/:id/versions/:n/restore',
    risk: 'critical',
  },
  'scenarios.retire': { route: 'versions.retire', path: '/api/v1/scenarios/:id/versions/:n/retire', risk: 'critical' },
  'scenarios.discard': {
    route: 'versions.discard',
    path: '/api/v1/scenarios/:id/versions/:n/discard',
    risk: 'critical',
  },
  'scenarios.keep': { risk: 'safe' },
  // Nothing in the box is sent before "Make the draft".
  'scenario.create.how': { risk: 'change' },
  'scenario.create.from': { risk: 'change' },
  'scenario.create.name': { risk: 'change' },
  'scenario.create.make': { route: 'scenarios.create', risk: 'change' },
  'scenario.create.leave': { risk: 'safe' },

  'reviews.row': { risk: 'safe' },
  'reviews.openOne': { risk: 'safe' },
  'decide.back': { risk: 'safe' },
  'decide.readAll': { risk: 'safe' },
  'decide.doubts': { risk: 'safe' },
  'decide.tryIn': { risk: 'safe' },
  'decide.tryIt': { route: 'attempts.start', risk: 'safe', closed: true },
  'try.language': { risk: 'safe' },
  'try.row': { risk: 'safe', closed: true },
  'try.goIn': { route: 'attempts.start', risk: 'safe', closed: true },
  'decide.decision': { risk: 'safe' },
  'decide.why': { risk: 'change', holds: 'words' },
  // Here a person says what they have read and looked at. Nobody can say that for them.
  'decide.language': { risk: 'change', closed: true },
  'decide.looked': { risk: 'change', closed: true },
  'decide.do': { route: 'versions.decide', path: '/api/v1/scenarios/:id/versions/:n/decision', risk: 'critical' },
  'publish.do': { route: 'versions.publish', path: '/api/v1/scenarios/:id/versions/:n/publish', risk: 'critical' },
  'publish.later': { risk: 'safe' },
  'publish.set': { risk: 'safe' },
  'publish.readAll': { risk: 'safe' },
  'publish.doubts': { risk: 'safe' },

  'coverage.course': { risk: 'safe' },
  'coverage.source': { risk: 'safe' },
  'coverage.add': { risk: 'safe' },
  'coverage.change': { risk: 'safe' },
  'coverage.text': { risk: 'change' },
  'coverage.save': { route: 'goals.update', risk: 'change' },
  'coverage.make': { route: 'goals.create', risk: 'change' },
  'coverage.leave': { risk: 'safe' },

  'studio.back': { risk: 'safe' },
  'studio.part': { risk: 'safe' },
  // Opens the box that asks what to look at. Nothing is sent before "Send it".
  'studio.send': { risk: 'safe' },
  'studio.sendNote': { risk: 'change', holds: 'words' },
  'studio.sendNow': { route: 'versions.submit', risk: 'change' },
  'studio.sendLeave': { risk: 'safe' },
  'studio.toDecide': { risk: 'safe' },
  'studio.toPublish': { risk: 'safe' },
  // What the checker finds can name a secret, so the page shows the Copilot none of it. Its buttons say only where they lead.
  'studio.finding': { risk: 'safe' },
  'studio.finding.fix': { risk: 'safe' },
  'studio.finding.watch': { risk: 'safe' },
  'studio.play': { risk: 'safe' },
  'studio.newVersion': { route: 'versions.create', risk: 'change' },
  // What two people wrote can hold a secret.
  'studio.settle': { route: 'versions.save', risk: 'change', closed: true },
  'studio.addPerson': { route: 'versions.save', risk: 'change' },
  'studio.person.name': { route: 'versions.save', risk: 'change', holds: 'people' },
  'studio.person.age': { route: 'versions.save', risk: 'change' },
  'studio.person.speech': { route: 'versions.save', risk: 'change' },
  'studio.person.figure': { route: 'versions.save', risk: 'change' },
  'studio.person.language': { route: 'versions.save', risk: 'change' },
  // Closed, because the Copilot may never read what a person hides (INV-01), and this is where it is written.
  'studio.person.persona': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.row': { risk: 'safe', closed: true },
  'studio.fact.add': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.wording': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.kind': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.tell': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.gives': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.guesses': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.opens': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.trust': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.addWay': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.dropWay': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.drop': { route: 'versions.save', risk: 'change', closed: true },
  'studio.fact.undo': { route: 'versions.save', risk: 'change', closed: true },
  // Some lines are said only once a secret is out, so their words are closed too.
  'studio.words.which': { risk: 'safe' },
  'studio.words.row': { risk: 'safe', closed: true },
  'studio.words.cell': { risk: 'safe', closed: true },
  'studio.words.line': { route: 'versions.save', risk: 'change', closed: true },
  'studio.goal.row': { risk: 'safe' },
  'studio.goal.add': { risk: 'safe' },
  'studio.goal.from': { risk: 'change' },
  'studio.goal.which': { risk: 'change' },
  'studio.goal.text': { risk: 'change' },
  'studio.goal.do': { route: 'versions.save', risk: 'change' },
  'studio.goal.leave': { risk: 'safe' },
  'studio.goal.shows': { route: 'versions.save', risk: 'change' },
  /** What its author named may say too much (CHK-11), so its words are kept back. */
  'studio.goal.showsOwn': { route: 'versions.save', risk: 'change', closed: true },
  'studio.goal.more': { route: 'versions.save', risk: 'change' },
  'studio.goal.source': { risk: 'safe' },
  'studio.goal.drop': { route: 'versions.save', risk: 'change' },
  'studio.goal.undo': { route: 'versions.save', risk: 'change' },
} as const satisfies Record<string, NamedControl>;

export type StudioControlName = keyof typeof STUDIO;
addControls(STUDIO);

/** What a component of the studio needs to register it, as "control" of list.ts. */
export const control = (name: StudioControlName, item?: string): Control => controlOf(name, STUDIO[name], item);
