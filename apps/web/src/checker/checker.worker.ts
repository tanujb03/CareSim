import { expose } from 'comlink';
import { checkerWork } from './work.ts';

// Runs beside the page, so that the author can go on scrolling and typing while a scenario is walked.
expose(checkerWork);
