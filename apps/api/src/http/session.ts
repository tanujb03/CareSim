import type { Role } from '@caresim/contracts';
import type { Language } from '@caresim/lang';
import type { Request } from 'express';

/** Who is calling, as the server knows it. Read from the database, never from the request (API 2.5). */
export type Session = {
  readonly userId: string;
  /** The active centre. Someone who belongs to none, such as the operator, has none. */
  readonly centreId?: string;
  readonly roles: readonly Role[];
  /** Set for a guest: only this visit may see what it creates (INV-22). */
  readonly guestVisit?: string;
};

/** The sign-in that a call belongs to. Kept apart from Session, which also travels with jobs. */
export type SignIn = {
  readonly id: string;
  /** What a call that changes something must send back (API 2.2). */
  readonly antiForgery: string;
  /** The language this person reads, also for errors. */
  readonly language: Language;
};

/** The name under which a device's own tries are counted, if it has signed in to this login before (SDD 17.1). */
export type OwnDevice = (req: Request, login: string) => Promise<string | undefined>;

/** Finds who is calling, or nothing. */
export type FindSession = (req: Request) => Promise<{ session: Session; signIn: SignIn } | undefined>;
