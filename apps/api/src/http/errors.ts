import { ERRORS, type ErrorAnswer, type ErrorCode } from '@caresim/contracts';
import { errorText } from '@caresim/lang';
import {
  MongoClientClosedError,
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

const DATABASE_GONE = [
  MongoClientClosedError,
  MongoNetworkError,
  MongoNotConnectedError,
  MongoOperationTimeoutError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
];

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (DATABASE_GONE.some((kind) => error instanceof kind)) return new ApiError('DB_UNAVAILABLE');
  // Express and its body reader give a status to what the caller did wrong.
  const status = error instanceof Error && 'status' in error ? Number(error.status) : 500;
  if (status === 413) return new ApiError('PAYLOAD_TOO_LARGE');
  if (status >= 400 && status < 500) return new ApiError('VALIDATION_FAILED');
  return new ApiError('INTERNAL');
}

export const statusOf = (code: ErrorCode): number => ERRORS[code].status;

/** The one form of every error (API 7). */
export const errorAnswer = ({ code, details }: ApiError, requestId: string): ErrorAnswer => ({
  code,
  message: errorText(code),
  retry: ERRORS[code].retry,
  requestId,
  ...(details ? { details } : {}),
});
