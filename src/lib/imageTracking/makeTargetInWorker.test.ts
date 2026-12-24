// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { DC_SCAN, jpegFrame, progressiveJpeg, REFINE_SCAN } from '../../../test/jpegFile';
import { pngImage } from '../../../test/mediaFiles';
import { makeTargetInWorker, targetLimits } from './makeTargetInWorker';
import { makeTarget } from './target';

/** 4096×4096 画素・約 200 KB で、ふつうに読むと何分もかかる JPEG */
const slow = progressiveJpeg(4096, 4096, [DC_SCAN, ...Array(4000).fill(REFINE_SCAN)]);

// 本物のスレッドを立てるので、混んでいる環境では 1 件に数秒かかる
describe('makeTargetInWorker', { timeout: 40_000 }, () => {
  it('同じスレッドで作ったものと同じデータを返す', async () => {
    const image = pngImage(600, 800, true);
    const made = await makeTargetInWorker(image);
    expect(made).toEqual(makeTarget(image));
    expect(Buffer.isBuffer(made?.luminance) && Buffer.isBuffer(made?.guide)).toBe(true);
  });

  it('読めない画像は null', async () => {
    expect(await makeTargetInWorker(Buffer.from('not an image'))).toBeNull();
  });

  it('時間の上限を超えたら打ち切って null を返す。そのあいだも、ほかの処理は止まらない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
    }, 50);
    expect(await makeTargetInWorker(slow, { ...targetLimits(), ms: 1500 })).toBeNull();
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(10);
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/^かざす画像の読み取りを打ち切りました（[1-9]\d{3} ミリ秒/),
    );
  });

  it('メモリの上限を超えたら、時間の上限を待たずに打ち切って null を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    // 幅 0 の画像は jpeg-js のメモリの上限に数えられず、空の行だけが大量に作られる
    const empty = Buffer.concat([
      jpegFrame(480, 640),
      ...Array(100).fill(jpegFrame(0, 65535, 255)),
    ]);
    const bomb = progressiveJpeg(480, 640, [DC_SCAN], empty);
    const start = performance.now();
    expect(await makeTargetInWorker(bomb, { ms: 60_000, megabytes: 300 })).toBeNull();
    expect(performance.now() - start).toBeLessThan(30_000);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/・\d+ MB）$/));
  });

  it('スレッドが終わり、使ったメモリを返してから結果を返す', async () => {
    const done: string[] = [];
    process.once('worker', (worker) => {
      worker.once('exit', () => done.push('exit'));
    });
    await makeTargetInWorker(pngImage(480, 640, false)).then(() => done.push('result'));
    expect(done).toEqual(['exit', 'result']);
  });

  it('スレッドのヒープが先に尽きても、サーバーのエラーにせず null を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.once('worker', (worker) => {
      const error = Object.assign(new Error('heap'), { code: 'ERR_WORKER_OUT_OF_MEMORY' });
      worker.emit('error', error);
      void worker.terminate();
    });
    expect(await makeTargetInWorker(pngImage(480, 640, false))).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: 'heap' }));
  });

  it.each([
    [500, 1500],
    [3000, 1500],
    [3002, 1501],
    [5998, 2999],
    [6000, 3000],
    [32_000, 3000],
  ])('メモリの上限は、空き %i MB なら %i MB（空きの半分。1500〜3000 MB）', (free, megabytes) => {
    vi.spyOn(process, 'availableMemory').mockReturnValue(free * 1e6);
    expect(targetLimits()).toEqual({ ms: 20_000, megabytes });
  });

  it('スレッドを動かせないときは、画像のせいにせず例外にする。次の画像は読める', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/nowhere');
    await expect(makeTargetInWorker(pngImage(480, 640, false))).rejects.toThrow('targetWorker.ts');
    cwd.mockRestore();
    expect(await makeTargetInWorker(pngImage(480, 640, false))).toMatchObject({ width: 480 });
  });

  it('続けて頼まれたら、前の画像が終わってから次を読む', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const done: string[] = [];
    const first = makeTargetInWorker(slow, { ...targetLimits(), ms: 1000 });
    const second = makeTargetInWorker(pngImage(480, 640, false));
    await Promise.all([
      first.then(() => done.push('first')),
      second.then(() => done.push('second')),
    ]);
    expect(done).toEqual(['first', 'second']);
  });
});
