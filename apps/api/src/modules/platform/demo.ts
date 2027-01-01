import type { Db } from 'mongodb';
import { GUEST_SCENARIO, guestPerson } from '../../data/guest-centre.ts';
import type { Demo } from '../identity/service.ts';
import { createGuestEnd } from './guest-end.ts';
import { createGuestThings } from './guest-things.ts';

/** The public demo, for the server that has it switched on. The centre itself must be there: addGuestCentre(). */
export const createDemo = (db: Db, dailyLimit: number): Demo => ({
  ...{ dailyLimit, scenarioId: GUEST_SCENARIO.scenarioId, personOf: guestPerson },
  ...{ thingsFor: createGuestThings(db), endAt: createGuestEnd(db) },
});
