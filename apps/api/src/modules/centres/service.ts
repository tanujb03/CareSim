import { createBatches } from './batches.ts';
import { type CentresParts, createPeople } from './people.ts';
import { createSettings } from './settings.ts';

export type Centres = ReturnType<typeof createCentres>;

/** Centres, who works in them, and their batches (SDD 4.2). */
export const createCentres = (parts: CentresParts) => ({
  settings: createSettings(parts),
  people: createPeople(parts),
  batches: createBatches(parts),
});
