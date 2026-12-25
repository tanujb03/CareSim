import { parentPort, workerData } from 'node:worker_threads';
import { checkInSteps } from '@caresim/engine';
import type { FromChecker, ToChecker } from './check.ts';

// The checker, in a thread of its own. Started only by check.ts, which has the types of both messages.
const { content, approved } = workerData as ToChecker;
const tell = (message: FromChecker) => parentPort?.postMessage(message);

const work = checkInSteps(content, approved);
let step = work.next();
for (; !step.done; step = work.next()) tell({ situations: step.value });
tell({ result: step.value });
