import { z } from 'zod';

/** Every error, API section 7.2. The words are in packages/lang, under "errors." and the code. */
export const ERRORS = {
  VALIDATION_FAILED: { status: 400, retry: 'no' },
  UNSUPPORTED_MEDIA: { status: 415, retry: 'no' },
  PAYLOAD_TOO_LARGE: { status: 413, retry: 'no' },
  UNAUTHENTICATED: { status: 401, retry: 'no' },
  BAD_CREDENTIALS: { status: 401, retry: 'no' },
  CODE_INVALID: { status: 401, retry: 'no' },
  SIGN_IN_LOCKED: { status: 429, retry: 'later' },
  CSRF_FAILED: { status: 403, retry: 'once' },
  EDGE_REQUIRED: { status: 403, retry: 'no' },
  FORBIDDEN: { status: 403, retry: 'no' },
  NOT_FOUND: { status: 404, retry: 'no' },
  SEPARATION_OF_DUTY: { status: 403, retry: 'no' },
  COPILOT_FORBIDDEN: { status: 403, retry: 'no' },
  COPILOT_OFF: { status: 409, retry: 'no' },
  CONFIRMATION_REQUIRED: { status: 428, retry: 'no' },
  CONFIRMATION_INVALID: { status: 403, retry: 'no' },
  CONSENT_REQUIRED: { status: 403, retry: 'no' },
  INVALID_STATE: { status: 409, retry: 'no' },
  EDIT_CONFLICT: { status: 409, retry: 'no' },
  ID_IN_USE: { status: 409, retry: 'no' },
  EMAIL_IN_USE: { status: 409, retry: 'no' },
  PHOTO_NEEDED: { status: 409, retry: 'no' },
  LAST_MANAGER: { status: 409, retry: 'no' },
  HAS_OPEN_WORK: { status: 409, retry: 'no' },
  CHECKER_FAILED: { status: 409, retry: 'no' },
  LANGUAGE_NOT_READY: { status: 409, retry: 'no' },
  ATTEMPT_OPEN: { status: 409, retry: 'no' },
  ATTEMPT_LIMIT: { status: 409, retry: 'no' },
  PRACTICE_CLOSED: { status: 409, retry: 'no' },
  ASSIGNMENT_CLOSED: { status: 409, retry: 'no' },
  SCENARIO_SUSPENDED: { status: 409, retry: 'no' },
  CLASS_CODE_INVALID: { status: 409, retry: 'no' },
  TURN_IN_PROGRESS: { status: 409, retry: 'later' },
  TURN_OUT_OF_ORDER: { status: 409, retry: 'no' },
  TURN_LOST: { status: 409, retry: 'no' },
  DEVICE_MOVED: { status: 409, retry: 'no' },
  SCORES_FIRST: { status: 409, retry: 'no' },
  RATE_LIMITED: { status: 429, retry: 'later' },
  DEMO_LIMIT: { status: 429, retry: 'no' },
  AI_BUSY: { status: 503, retry: 'later' },
  SPEECH_UNAVAILABLE: { status: 503, retry: 'later' },
  DB_UNAVAILABLE: { status: 503, retry: 'later' },
  INTERNAL: { status: 500, retry: 'once' },
} as const satisfies Record<string, { status: number; retry: 'no' | 'once' | 'later' }>;

export type ErrorCode = keyof typeof ERRORS;
export const ErrorCode = z.enum(Object.keys(ERRORS) as [ErrorCode, ...ErrorCode[]]);

export const errorWordingKey = <C extends ErrorCode>(code: C): `errors.${C}` => `errors.${code}`;

/** Any route may answer with these, API section 7.1. */
export const COMMON_ERRORS = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'PAYLOAD_TOO_LARGE',
  'CSRF_FAILED',
  'EDGE_REQUIRED',
  'RATE_LIMITED',
  'DB_UNAVAILABLE',
  'INTERNAL',
] as const satisfies readonly ErrorCode[];

/** Critical routes add these. */
export const CRITICAL_ERRORS = [
  'CONFIRMATION_REQUIRED',
  'CONFIRMATION_INVALID',
  'COPILOT_FORBIDDEN',
] as const satisfies readonly ErrorCode[];

/** The one form of every error. */
export const ErrorAnswer = z.strictObject({
  code: ErrorCode,
  message: z.string(),
  retry: z.enum(['no', 'once', 'later']),
  requestId: z.string(),
  details: z.record(z.string(), z.json()).optional(),
});
export type ErrorAnswer = z.infer<typeof ErrorAnswer>;
