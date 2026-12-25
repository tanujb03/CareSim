import { Email } from '@caresim/contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { now } from '../../clock.ts';
import type { UserDoc } from '../../data/collections.ts';
import { ownMemberships } from '../../data/own-memberships.ts';
import { system, together } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { newSignInCode, oneLogin } from './codes.ts';
import { hashSecret } from './secrets.ts';

const LASTS = 24 * 3_600_000;

export type OneTime = { readonly login: string; readonly code: string; readonly until: Date };
export type Known = {
  readonly login: string;
  readonly name: string;
  readonly operator: boolean;
  /** The names of the centres where they work now. */
  readonly centres: readonly string[];
  /** They work in one centre, and nobody else manages it. So nobody there can give them a new code. */
  readonly onlyManager: boolean;
};
/** Why nothing was changed, in one sentence for whoever runs the script. */
export class NotDone extends Error {
  override name = 'NotDone';
}

/**
 * For the script "pnpm operator" only: no route leads here, and no route may (decided after S1-06). Each step ends the
 * old password and every sign-in at once, and gives a one-time code that sets a new password on the page for a first
 * sign-in.
 */
export function createRecovery({ client, db }: { readonly client: MongoClient; readonly db: Db }) {
  const users = system(db, 'users');
  const sessions = system(db, 'sessions');
  const memberships = ownMemberships(db);

  function emailOf(typed: string): string {
    const read = Email.safeParse(typed.trim());
    if (!read.success)
      throw new NotDone('That is not an email address. Someone with an ID gets a new code from their centre.');
    return oneLogin(read.data);
  }
  type Found = Known & { readonly user: UserDoc; readonly managesAlone: string | undefined };
  async function look(typed: string): Promise<Found | undefined> {
    const user = await users.findOne({ login: emailOf(typed) });
    if (!user) return undefined;
    const names = await memberships.namesOfCentres(await memberships.of(user._id));
    const managesAlone = await memberships.managesAlone(user._id);
    return {
      ...{ user, login: user.login, name: user.name, operator: user.operator === true },
      ...{ centres: [...names.values()], managesAlone, onlyManager: managesAlone !== undefined },
    };
  }
  async function mustKnow(typed: string) {
    const known = await look(typed);
    if (!known) throw new NotDone('Nobody has this email address here.');
    return known;
  }
  async function newCode() {
    const code = newSignInCode();
    const until = new Date(now().getTime() + LASTS);
    return { code, until, recovery: { hash: await hashSecret(code), until } };
  }
  /** Asked again once the person is written to: an invitation may have been accepted in between. */
  async function stillIn(centres: number, userId: string, session: ClientSession): Promise<void> {
    if ((await memberships.of(userId, session)).length !== centres)
      throw new NotDone('Where they work has changed at this very moment. Try again.');
  }

  /**
   * From now on only the new code opens this login: while it waits, no centre can set another secret. "alone" is the
   * centre that only they manage, if that is why they are helped.
   */
  async function giveCode(
    { user: { _id, login }, centres }: Pick<Found, 'centres' | 'user'>,
    { alone, ...more }: { operator?: true; alone?: string | undefined } = {},
  ): Promise<OneTime> {
    const { code, until, recovery } = await newCode();
    await together(client, async (session) => {
      const change = { $set: { ...more, recovery, secretEndedAt: now() }, $unset: { secretEndedBy: 1 as const } };
      await users.updateOne({ _id }, change, { session });
      await stillIn(centres.length, _id, session);
      if (alone !== undefined && (await memberships.managesAlone(_id, session)) !== alone)
        throw new NotDone('Who manages their centre has changed at this very moment. Try again.');
      await sessions.deleteMany({ userId: _id }, { session });
    });
    return { login, code, until };
  }

  return {
    async look(typed: string): Promise<Known | undefined> {
      const found = await look(typed);
      if (!found) return undefined;
      const { login, name, operator, centres, onlyManager } = found;
      return { login, name, operator, centres, onlyManager };
    },

    /** Makes the platform's operator, or gives that login a new code. */
    async operator(typed: string, name: string): Promise<OneTime> {
      const known = await look(typed);
      if (known) return giveCode(known, { operator: true });
      if (name.trim() === '') throw new NotDone('A new operator needs a name.');
      const { code, until, recovery } = await newCode();
      const login = emailOf(typed);
      await users.insertOne({ _id: newId(), login, name: name.trim(), operator: true, recovery });
      return { login, code, until };
    },

    /** Someone who forgot their password, and whom no centre can help. */
    async forgotten(typed: string): Promise<OneTime> {
      const known = await mustKnow(typed);
      const { user, operator, centres, managesAlone } = known;
      const needsCentre = !operator && centres.length === 1;
      if (needsCentre && managesAlone === undefined)
        throw new NotDone(`They work in ${centres[0]}. A manager there gives them a new sign-in code, under People.`);
      if (!operator && user.secretHash === undefined && user.recovery === undefined)
        throw new NotDone('They have never had a password. An invitation from a centre lets them choose one.');
      return giveCode(known, needsCentre ? { alone: managesAlone } : {});
    },

    /**
     * Someone else came in with this email, because an invitation was wrong. Its owner starts as a new person, with the
     * invitations that nobody has accepted yet, and needs new codes for them. What the other one did stays with them, and
     * the owner never sees it.
     */
    async emailTaken(typed: string, name: string): Promise<OneTime> {
      const { user, operator, centres } = await mustKnow(typed);
      if (operator) throw new NotDone('This is the operator of the platform.');
      if (centres.length > 0)
        throw new NotDone(`Whoever uses it now works in ${centres.join(', ')}. First that centre removes them.`);
      if (name.trim() === '') throw new NotDone('The owner of the email needs a name.');
      const { code, until, recovery } = await newCode();
      const { _id, login } = user;
      const owner = newId();
      await together(client, async (session) => {
        // Not an email and not an ID, so nobody can type it.
        const away = { login: `gone:${_id}`, secretEndedAt: now() };
        await users.updateOne({ _id }, { $set: away, $unset: { secretEndedBy: 1, recovery: 1 } }, { session });
        await stillIn(0, _id, session);
        await sessions.deleteMany({ userId: _id }, { session });
        await users.insertOne({ _id: owner, login, name: name.trim(), recovery }, { session });
        await memberships.giveInvitations(_id, owner, session);
      });
      return { login, code, until };
    },
  };
}
