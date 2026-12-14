import { parentPort, workerData } from 'node:worker_threads';
import { planExpedition } from './expedition.ts';

if (parentPort) parentPort.postMessage(planExpedition(workerData));
