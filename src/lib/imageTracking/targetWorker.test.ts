// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { pngImage } from '../../../test/mediaFiles';
import { makeTarget } from './target';

const thread = vi.hoisted(() => ({
  workerData: undefined as Uint8Array | undefined,
  parentPort: { postMessage: vi.fn() },
}));
vi.mock('node:worker_threads', () => ({ ...thread, default: thread }));

it('渡された画像から作ったデータを、呼び出し元のスレッドに送る', async () => {
  const image = pngImage(480, 640, true);
  thread.workerData = new Uint8Array(image);
  await import('./targetWorker');
  expect(thread.parentPort.postMessage).toHaveBeenCalledExactlyOnceWith(makeTarget(image));
});

it('Node.js がじかに読めるよう、import には .ts まで書く', async () => {
  for (const file of ['targetWorker.ts', 'target.ts']) {
    const source = await readFile(`${import.meta.dirname}/${file}`, 'utf8');
    const relative = [...source.matchAll(/from '(\.[^']*)'/g)].map((match) => match[1]);
    expect(relative.length).toBeGreaterThan(0);
    expect(relative.filter((path) => !path?.endsWith('.ts'))).toEqual([]);
  }
});
