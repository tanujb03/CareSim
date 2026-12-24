import { type CentresParts, createPeople } from './people.ts';

export type Centres = ReturnType<typeof createCentres>;

/** Centres, who works in them, and their batches (SDD 4.2). */
export const createCentres = (parts: CentresParts) => ({ people: createPeople(parts) });
