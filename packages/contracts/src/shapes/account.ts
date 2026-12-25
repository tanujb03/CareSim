import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Day, Id, Language, line, Ref, words } from './common.ts';

export const Role = z.enum(['trainee', 'trainer', 'reviewer', 'manager', 'assessor', 'supervisor', 'operator']);
export type Role = z.infer<typeof Role>;
/** Roles a centre can give. The operator belongs to the platform. */
export const CentreRole = Role.exclude(['operator']);
export type CentreRole = z.infer<typeof CentreRole>;

export const Email = z.email().max(LIMITS.email);
/** The centre's code, a dash and 4 digits, such as SHAKTI-0417. */
export const LoginId = z.string().regex(/^[A-Z]{3,12}-\d{4}$/);
export const Login = z.union([LoginId, Email]);

const Pin = z.string().regex(/^\d{6}$/);
const Password = words(LIMITS.passwordMax).refine(
  (p) => [...new Intl.Segmenter().segment(p)].length >= LIMITS.passwordMin,
  { error: `At least ${LIMITS.passwordMin} characters` },
);
export const Secret = z.union([Pin, Password]);

/** An ID goes with a PIN, an email with a password (SDD 17.1). */
export const secretFor = (login: string): z.ZodType<string> => (LoginId.safeParse(login).success ? Pin : Password);

/** One digit six times, a run up or down, or a pair or three digits repeated. See decisions B-30. */
export function isEasyPin(pin: string): boolean {
  const steps = new Set([...pin].slice(1).map((digit, i) => (Number(digit) - Number(pin[i]) + 10) % 10));
  const isRun = steps.size === 1 && [0, 1, 9].some((step) => steps.has(step));
  return isRun || /^(\d{2})\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin);
}

/** 6 letters or digits, never 0, O, 1 or I. Typed with spaces or small letters, it still fits. */
export const OneTimeCode = z
  .string()
  .transform((typed) => typed.replace(/\s/g, '').toUpperCase())
  .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/));

export const Settings = z.strictObject({
  language: Language,
  sceneLevel: z.enum(['auto', 'high', 'medium', 'low']),
  theme: z.enum(['auto', 'day', 'evening']),
  motion: z.enum(['full', 'reduced']),
  sound: z.boolean(),
  autoSend: z.boolean(),
  voiceTips: z.boolean(),
  copilotSpeed: z.enum(['show_me', 'guide_me', 'just_do_it']),
});
export type Settings = z.infer<typeof Settings>;

export const Purpose = z.enum(['voice', 'movement_camera', 'presence_check', 'start_photo', 'share_strengths']);
export type Purpose = z.infer<typeof Purpose>;

const Membership = z.strictObject({ id: Id, centre: line, roles: z.array(Role).min(1) });

export const Me = z.strictObject({
  id: Id,
  name: line,
  kind: z.enum(['person', 'guest']),
  memberships: z.array(Membership),
  active: Membership.optional(),
  settings: Settings,
  allowed: z.array(z.string()),
  needsConsent: z.array(Purpose),
  antiForgery: z.string(),
  unread: count,
  /** Chosen when signing in. The session is then short, and the page keeps nothing (API 2.1). */
  sharedPhone: z.boolean(),
  /** What they sign in with. It goes with the login, not with the role. A guest has none. */
  secret: z.enum(['pin', 'password']).optional(),
  deletesOn: Day.optional(),
  demoScenarioId: Id.optional(),
});
export type Me = z.infer<typeof Me>;
/** Me, and the cookie is set. */
export const Session = Me;

export const Consent = z.strictObject({
  purpose: Purpose,
  wordingVersion: z.int().min(1),
  text: line,
  given: At.optional(),
  withdrawn: At.optional(),
});
export type Consent = z.infer<typeof Consent>;

export const Grant = z.strictObject({
  id: Id,
  kind: z.enum(['assessor', 'supervisor']),
  person: Ref,
  /** Chosen visits for an assessor; one trainee's strengths for a care supervisor. */
  scope: z.union([z.strictObject({ attemptIds: z.array(Id).min(1) }), z.strictObject({ trainee: Ref })]),
  until: At,
  ended: At.optional(),
});
export type Grant = z.infer<typeof Grant>;

/** Missing means the phone is one's own. */
const sharedPhone = z.boolean().optional();
export const SignIn = z.strictObject({ login: Login, secret: Secret, sharedPhone });
export const Activate = z.strictObject({
  login: Login,
  code: OneTimeCode,
  newSecret: Secret,
  adultConfirmed: z.literal(true),
  sharedPhone,
});
export const SwitchMembership = z.union([z.strictObject({ membershipId: Id }), z.strictObject({ role: Role })]);
export const ChangeSecret = z.strictObject({ current: Secret, next: Secret });
export const SignedInDevice = z.strictObject({ id: Id, device: line, lastSeen: At, current: z.boolean() });
export const AskConfirmation = z.strictObject({
  route: z.string().regex(/^[a-zA-Z]+\.[a-zA-Z]+$/),
  path: z.string().startsWith('/api/v1/'),
  /** SHA-256 of the exact bytes about to be sent. */
  bodyHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const Confirmation = z.strictObject({ code: z.string(), expiresAt: At });
export const GiveConsent = z.strictObject({ purpose: Purpose, wordingVersion: z.int().min(1), language: Language });
export const WithdrawnConsent = z.strictObject({ consent: Consent, stops: z.array(line) });
export const MyShares = z.strictObject({ shares: z.array(Grant), canShareWith: z.array(Ref) });
export const ShareStrengths = z.strictObject({ id: Id, supervisorId: Id, until: At });
export const DeleteMe = z.strictObject({ secret: Secret });
export const DeletesOn = z.strictObject({ deletesOn: Day });
