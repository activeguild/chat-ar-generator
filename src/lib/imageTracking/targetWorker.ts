// makeTargetInWorker.ts が別スレッドで動かす。テストでは Node.js がじかに読むので、ここから先の import には .ts まで書く
import { type MessagePort, parentPort, workerData } from 'node:worker_threads';
import { makeTarget } from './target.ts';

const { image } = workerData as { image: Uint8Array };
(parentPort as MessagePort).postMessage(makeTarget(Buffer.from(image)));
