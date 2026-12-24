export * from './errors.ts';
// Words for the placeholder page only. The language packs replace this in S1-08.
const PLACEHOLDER = { working: 'The API is answering.', notWorking: 'The API is not answering.' };

export function apiStatusText(answering: boolean): string {
  return answering ? PLACEHOLDER.working : PLACEHOLDER.notWorking;
}
