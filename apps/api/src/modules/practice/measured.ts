// What the AI tests in evals ask with and check with, so that what is measured is what runs (SDD 4.1). Nothing else of the
// API can be imported from outside.
export { type Line, speakerOf, whatHeKnows } from './patient.ts';
export { type Fault, faultIn } from './reply-check.ts';
export { openingOf } from './view.ts';
