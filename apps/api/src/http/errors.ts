import { ERRORS, type ErrorAnswer, type ErrorCode } from '@caresim/contracts';
import { errorText, type Language } from '@caresim/lang';
import {
  MongoClientClosedError,
  MongoDriverError,
  MongoNetworkError,
  MongoNotConnectedError,
  MongoOperationTimeoutError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
} from 'mongodb';

type Extra = { readonly details?: NonNullable<ErrorAnswer['details']>; readonly retryAfter?: number };

/** A refusal the caller should hear about. Anything else thrown becomes INTERNAL. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly details: Extra['details'];
  /** Seconds. */
  readonly retryAfter: number | undefined;

  constructor(code: ErrorCode, { details, retryAfter }: Extra = {}) {
    super(code);
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

/** One wrong thing in a request that its schema cannot see, in the same form as the schemas' own. */
export const wrongField = (field: string, problem: string): ApiError =>
  new ApiError('VALIDATION_FAILED', { details: { fields: [{ field, problem }] } });

const DATABASE_GONE = [
  MongoClientClosedError,
  MongoNetworkError,
  MongoNotConnectedError,
  MongoOperationTimeoutError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
];

/** No connection became free in time. The driver does not export this one. */
const isQueueTooLong = (error: unknown) =>
  error instanceof MongoDriverError && error.name === 'MongoWaitQueueTimeoutError';

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (DATABASE_GONE.some((kind) => error instanceof kind) || isQueueTooLong(error))
    return new ApiError('DB_UNAVAILABLE');
  // Only what Express and its body reader say about the request itself. Another service's 401 is not the caller's fault.
  const type = error instanceof Error && 'type' in error ? String(error.type) : '';
  if (type === 'entity.too.large') return new ApiError('PAYLOAD_TOO_LARGE');
  if (/^(encoding|entity|request|charset|stream)\./.test(type)) return new ApiError('VALIDATION_FAILED');
  if (error instanceof URIError) return new ApiError('VALIDATION_FAILED'); // An address like /goals/%zz
  return new ApiError('INTERNAL');
}

export const statusOf = (code: ErrorCode): number => ERRORS[code].status;

/** The one form of every error (API 7). */
export const errorAnswer = async (
  { code, details }: ApiError,
  requestId: string,
  language: Language,
): Promise<ErrorAnswer> => ({
  code,
  message: await errorText(code, language),
  retry: ERRORS[code].retry,
  requestId,
  ...(details ? { details } : {}),
});
