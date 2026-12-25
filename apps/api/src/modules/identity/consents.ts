import type { Consent, GiveConsent, Purpose } from '@caresim/contracts';
import { CONSENT_WORDING, consentWords, LANGUAGES, type Language, PURPOSES, READY_LANGUAGES } from '@caresim/lang';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { ConsentDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { MustConsent } from '../../http/consent.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';

type Parts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly inTurn: (userId: string, session: ClientSession) => Promise<void>;
  readonly languageOf: (session: Session) => Promise<Language>;
};

const isOfToday = ({ purpose, wordingVersion }: ConsentDoc) => wordingVersion === CONSENT_WORDING[purpose];
/** Agreed to the words of today, and not taken back. */
const counts = (doc: ConsentDoc) => isOfToday(doc) && doc.withdrawn === undefined;

/**
 * What a person has agreed to, one purpose at a time (SDD 13, 18). It is theirs, in whichever centre they work.
 * Nothing keeps a copy: each use asks the database, so taking it back counts from the next call.
 */
export function createConsents({ client, db, inTurn, languageOf }: Parts) {
  const scopes = createScopes(db);
  const consents = scoped(db, 'consents');

  /** A guest agrees for their own visit. Somebody else's consent is never theirs, also in the prepared demo (INV-22). */
  const own = ({ guestVisit }: Session) => (guestVisit === undefined ? {} : { guestVisit });

  /** The newest of each purpose. IDs sort by time. */
  async function newest(caller: Session, session?: ClientSession): Promise<ReadonlyMap<Purpose, ConsentDoc>> {
    const all = await consents.list(scopes.self(caller), own(caller), session ? { session } : {});
    return new Map(all.map((doc) => [doc.purpose, doc]));
  }

  /** Someone who agreed to older words is shown as not asked yet, because they have to be asked again. */
  async function shown(purpose: Purpose, language: Language, doc: ConsentDoc | undefined): Promise<Consent> {
    const { text } = await consentWords(purpose, language);
    return {
      ...{ purpose, wordingVersion: CONSENT_WORDING[purpose], text },
      ...(doc && isOfToday(doc) ? { given: doc.given.toISOString() } : {}),
      ...(doc && isOfToday(doc) && doc.withdrawn ? { withdrawn: doc.withdrawn.toISOString() } : {}),
    };
  }

  const mustHave: MustConsent = async (caller, purpose) => {
    const all = await consents.list(scopes.self(caller), { ...own(caller), purpose });
    if (!all.some(counts)) throw new ApiError('CONSENT_REQUIRED', { details: { purpose } });
  };

  return {
    mustHave,

    /** The purposes a page must still ask for, each when it is first needed. */
    async missing(caller: Session): Promise<Purpose[]> {
      const found = await newest(caller);
      return PURPOSES.filter((purpose) => {
        const doc = found.get(purpose);
        return !doc || !counts(doc);
      });
    },

    async list(caller: Session) {
      const [language, found] = await Promise.all([languageOf(caller), newest(caller)]);
      return { items: await Promise.all(PURPOSES.map((purpose) => shown(purpose, language, found.get(purpose)))) };
    },

    async give(caller: Session, given: z.infer<typeof GiveConsent>, audit: AuditOfCall): Promise<Consent> {
      const { purpose, wordingVersion } = given;
      // A page that was left open shows older words. Nobody agrees to what they have not read.
      if (wordingVersion !== CONSENT_WORDING[purpose]) throw wrongField('wordingVersion', 'not_the_current_one');
      if (!LANGUAGES.some((known) => known === given.language)) throw wrongField('language', 'unknown');
      // Of a language that is not ready, only the English words were there to read.
      const asked = READY_LANGUAGES.find((ready) => ready === given.language) ?? 'en';
      const { readIn } = await consentWords(purpose, asked);
      const doc = await together(client, async (session) => {
        await inTurn(caller.userId, session);
        const before = (await newest(caller, session)).get(purpose);
        if (before && counts(before)) {
          audit.nothingChanged();
          return before;
        }
        const mine = { _id: newId(), userId: caller.userId, purpose, wordingVersion, language: readIn };
        const made = await consents.create(scopes.self(caller), { ...mine, given: now() }, {}, { session });
        const after = { given: true, wordingVersion, language: readIn };
        await audit.record({ target: { kind: 'consent', id: purpose }, after }, { session });
        return made.doc;
      });
      return shown(purpose, asked, doc);
    },

    /** As easy as giving: one click, no reason asked, and it cannot fail because there was nothing to take back. */
    async withdraw(caller: Session, purpose: Purpose, audit: AuditOfCall) {
      const language = await languageOf(caller);
      const doc = await together(client, async (session) => {
        await inTurn(caller.userId, session);
        const open = { purpose, withdrawn: { $exists: false } };
        const ended = await consents.noteAll(scopes.self(caller), open, { withdrawn: now() }, { session });
        if (ended === 0) audit.nothingChanged();
        else {
          const target = { kind: 'consent', id: purpose };
          await audit.record({ target, before: { given: true }, after: { given: false } }, { session });
        }
        return (await newest(caller, session)).get(purpose);
      });
      const { stops } = await consentWords(purpose, language);
      return { consent: await shown(purpose, language, doc), stops: [stops] };
    },
  };
}
