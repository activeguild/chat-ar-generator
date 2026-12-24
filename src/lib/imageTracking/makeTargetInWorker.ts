import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { MadeTarget } from './target';

/** 読み取りを打ち切る上限。megabytes は、読み始めてから増えたプロセス全体のメモリ */
type Limits = { ms: number; megabytes: number };

/**
 * いちばん重い正しい画像（4096×4096 画素・10 MB 近いプログレッシブの JPEG。約 5 秒・約 950 MB）でも余る上限。
 * 増えたメモリには、同時に届いた動画など、ほかの処理の分も入る。正しい画像を断らないよう 3000 MB まで許し、
 * 空きの少ない PC では、サーバーごと落ちる前に止まるよう 1500 MB まで下げる
 */
export function targetLimits(): Limits {
  const half = process.availableMemory() / 1e6 / 2;
  return { ms: 20_000, megabytes: Math.min(3000, Math.max(1500, half)) };
}

const CHECK_MS = 50;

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
    worker.once('error', (error: NodeJS.ErrnoException) => {
      // メモリの少ない PC では、megabytesより先に、スレッドのヒープの上限に届くことがある
      if (error.code !== 'ERR_WORKER_OUT_OF_MEMORY') return reject(error);
      console.error(error);
    });
    // スレッドが終わってから次の画像に進む。前の画像のメモリが残っていると、次の画像の増えた分を少なく見積もる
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
export function makeTargetInWorker(data: Buffer, limits?: Limits): Promise<MadeTarget | null> {
  const made = last.then(() => run(data, limits ?? targetLimits()));
  last = made.catch(() => {});
  return made;
}
