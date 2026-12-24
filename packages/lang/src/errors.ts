import type { ErrorCode } from '@caresim/contracts';

/**
 * What a person reads when a call fails. English only until the language packs (S1-08) bring the others.
 * The sentences are the meanings in section 7.2 of the API contract, without the notes for programmers.
 * Two come from elsewhere: DB_UNAVAILABLE from design section 19, and INTERNAL from the screen "Errors".
 */
const ENGLISH: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: 'Something in the request is missing or wrong.',
  UNSUPPORTED_MEDIA: 'File type not accepted.',
  PAYLOAD_TOO_LARGE: 'Too big.',
  UNAUTHENTICATED: 'Not signed in, or the session has ended.',
  BAD_CREDENTIALS: 'ID, email, PIN or password is wrong.',
  CODE_INVALID: 'One-time code is wrong, used or old.',
  SIGN_IN_LOCKED: 'Locked on this device, or for the day.',
  CSRF_FAILED: 'Anti-forgery value missing or old.',
  EDGE_REQUIRED: 'Did not come through the web app.',
  FORBIDDEN: 'Your role in this centre cannot do this.',
  NOT_FOUND: 'Does not exist, or belongs to another centre.',
  SEPARATION_OF_DUTY: 'You wrote it, trained them, or otherwise may not judge it.',
  COPILOT_FORBIDDEN: 'A critical action came from the Copilot.',
  COPILOT_OFF: 'The Copilot is off during an independent attempt.',
  CONFIRMATION_REQUIRED: 'A person must confirm first.',
  CONFIRMATION_INVALID: 'Code used, older than 2 minutes, or for different contents.',
  CONSENT_REQUIRED: 'Consent is needed.',
  INVALID_STATE: 'Not possible now.',
  EDIT_CONFLICT: 'Someone else saved first.',
  ID_IN_USE: 'That ID already exists with different contents.',
  EMAIL_IN_USE: 'That person already belongs to this centre.',
  PHOTO_NEEDED: 'This assignment needs the start photo first, or a supervised session.',
  LAST_MANAGER: 'A centre must keep one manager.',
  HAS_OPEN_WORK: 'Open assignments, attempts or reviews remain.',
  CHECKER_FAILED: 'The scenario has errors.',
  LANGUAGE_NOT_READY: 'That language is not approved for this scenario, or not switched on.',
  ATTEMPT_OPEN: 'You already have this open. Continue there, or finish it first.',
  ATTEMPT_LIMIT: 'No attempts left.',
  PRACTICE_CLOSED: 'Closed for free practice while an independent assignment is open.',
  ASSIGNMENT_CLOSED: 'Closed by the trainer.',
  SCENARIO_SUSPENDED: 'Suspended for new attempts.',
  CLASS_CODE_INVALID: 'Wrong or old class code.',
  TURN_IN_PROGRESS: 'This attempt is still working on a turn.',
  TURN_OUT_OF_ORDER: 'The turns are out of order.',
  TURN_LOST: 'The turn could not be saved.',
  DEVICE_MOVED: 'The attempt continues on another device.',
  SCORES_FIRST: 'Give your own scores before seeing or changing AI results.',
  RATE_LIMITED: 'Too many requests.',
  DEMO_LIMIT: 'Demo limit reached.',
  AI_BUSY: 'Every AI service is at its limit or failing. Nothing was saved.',
  SPEECH_UNAVAILABLE: 'Use text.',
  DB_UNAVAILABLE: "We can't save right now.",
  INTERNAL: 'Something broke here, not on your side.',
};

export const errorText = (code: ErrorCode): string => ENGLISH[code];
