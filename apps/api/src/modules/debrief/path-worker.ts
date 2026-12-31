import { parentPort, workerData } from 'node:worker_threads';
import { findPathNotTaken } from '@caresim/engine';
import type { ToPathFinder } from './path.ts';

// Started only by path.ts, which has the types of both messages.
const { content, turns } = workerData as ToPathFinder;
parentPort?.postMessage(findPathNotTaken(content, turns));
