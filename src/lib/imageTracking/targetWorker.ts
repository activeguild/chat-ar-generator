// makeTargetInWorker.ts が別スレッドで動かす。Node.js がじかに読むので、ここから先の import には .ts まで書く
import { type MessagePort, parentPort, workerData } from 'node:worker_threads';
import { makeTarget } from './target.ts';

(parentPort as MessagePort).postMessage(makeTarget(Buffer.from(workerData as Uint8Array)));
