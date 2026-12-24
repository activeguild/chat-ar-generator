import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { MadeTarget } from './target';

/**
 * いちばん重い正しい画像（4096×4096 画素・10 MB 近いプログレッシブの JPEG。約 5 秒・約 950 MB）でも余る上限。
 * megabytes は、読み始めてから増えたプロセス全体のメモリ
 */
export const TARGET_LIMITS = { ms: 20_000, megabytes: 1500 };

const CHECK_MS = 50;

type Limits = typeof TARGET_LIMITS;

function run(data: Buffer, limits: Limits): Promise<MadeTarget | null> {
  return new Promise((resolve, reject) => {
    // Turbopack はこの書き方を見つけて、スレッドの中身もバンドルする。Next.js の外（テスト）では、このファイルをじかに読む
    const file = join(process.cwd(), 'src', 'lib', 'imageTracking', 'targetWorker.ts');
    const worker = new Worker(file, {
      // Turbopack は workerData を 1 段だけ展開して作り替える。画像をじかに渡すと、1 バイトずつの項目に壊れる
      workerData: { image: data },
      // 開発サーバーの起動の引数と環境変数（API キーなど）を引き継がない
      execArgv: [],
      env: {},
    });
    const start = performance.now();
    const before = process.memoryUsage.rss();
    // Worker の resourceLimits は JavaScript のヒープしか抑えず、画像の配列の入るメモリは何 GB でも増える
    let result: MadeTarget | null = null;
    const timer = setInterval(() => {
      const ms = performance.now() - start;
      const megabytes = (process.memoryUsage.rss() - before) / 1e6;
      if (ms < limits.ms && megabytes < limits.megabytes) return;
      clearInterval(timer);
      console.error(
        `かざす画像の読み取りを打ち切りました（${Math.round(ms)} ミリ秒・${Math.round(megabytes)} MB）`,
      );
      void worker.terminate();
    }, CHECK_MS);
    worker.once('message', (made: MadeTarget | null) => {
      // スレッドをまたぐと Buffer は Uint8Array になる
      result = made && {
        ...made,
        luminance: Buffer.from(made.luminance),
        guide: Buffer.from(made.guide),
      };
    });
    worker.once('error', reject);
    // 使ったメモリを返し終えてから次の画像に進む。残っていると、次の画像の増えた分を少なく見積もる
    worker.once('exit', () => {
      clearInterval(timer);
      resolve(result);
    });
  });
}

let last: Promise<unknown> = Promise.resolve();

/**
 * makeTarget を別スレッドで動かす。読むのに長くかかる・メモリを使い切るように細工された画像でも、
 * サーバーを止めずに打ち切り、読めない画像と同じ null を返す。
 * 1 枚で 1 GB 近く使うことがあるので、重ならないように 1 枚ずつ動かす
 */
export function makeTargetInWorker(
  data: Buffer,
  limits: Limits = TARGET_LIMITS,
): Promise<MadeTarget | null> {
  const made = last.then(() => run(data, limits));
  last = made.catch(() => {});
  return made;
}
