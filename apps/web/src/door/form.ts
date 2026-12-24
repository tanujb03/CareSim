import { CallFailed } from '../api/call.ts';

/** Puts the person at the first field that is not right, so that a screen reader reads why. */
export function toFirstWrong(form: HTMLFormElement | null): void {
  form?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
}

/** Which fields the API found wrong, and how. */
export function wrongFields(error: unknown): ReadonlyMap<string, string> {
  if (!(error instanceof CallFailed) || error.code !== 'VALIDATION_FAILED') return new Map();
  const fields: unknown = error.details && Reflect.get(error.details, 'fields');
  if (!Array.isArray(fields)) return new Map();
  return new Map(fields.map(({ field, problem }) => [String(field), String(problem)]));
}
