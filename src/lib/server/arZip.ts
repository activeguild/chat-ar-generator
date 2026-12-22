import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isServedFile } from './arFiles.ts';
import type { ZipEntry } from './zip.ts';

export type ArFolder =
  { kind: 'files'; files: ZipEntry[] } | { kind: 'missing' } | { kind: 'busy' };

export type PublishedFolder = ArFolder | { kind: 'gone' };

/** 書き出したことがあるのにフォルダが無いとき、読み直すまで待つ時間（入れ替えの 2 つの名前の変更の間） */
const RETRY_MS = 500;

const isNotFound = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

type Snapshot = { ino: number; changedMs: number; names: string[] };

/**
 * フォルダの識別と、配るファイルの名前の一覧（名前の順）。inode は消したフォルダの番号が使い回されるので、
 * 中身・名前を変えたときに進む ctime も合わせて見る
 */
async function snapshot(dir: string): Promise<Snapshot> {
  const { ino, ctimeMs } = await stat(dir);
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && isServedFile(entry.name))
    .map((entry) => entry.name)
    .sort();
  return { ino, changedMs: ctimeMs, names };
}

/**
 * 書き出した AR ページのフォルダから、生成ページのサーバーが配るファイルだけを名前の順に読む。
 * フォルダが無ければ missing。書き出しはフォルダごと入れ替える（replaceFolder）ので、読み終えた後も
 * フォルダと一覧が読む前と同じで、index.html があるときだけ files を返し、それ以外は busy
 * （入れ替えの前後の版が混ざったものを渡さない）
 */
export async function readArFolder(
  dir: string,
  read: (path: string) => Promise<Buffer> = readFile,
): Promise<ArFolder> {
  let before: Snapshot;
  try {
    before = await snapshot(dir);
  } catch (error) {
    if (isNotFound(error)) return { kind: 'missing' };
    throw error;
  }
  if (!before.names.includes('index.html')) return { kind: 'busy' };
  const files: ZipEntry[] = [];
  try {
    for (const name of before.names) files.push({ name, data: await read(join(dir, name)) });
    const after = await snapshot(dir);
    if (
      after.ino !== before.ino ||
      after.changedMs !== before.changedMs ||
      after.names.join('/') !== before.names.join('/')
    ) {
      return { kind: 'busy' };
    }
  } catch (error) {
    if (isNotFound(error)) return { kind: 'busy' };
    throw error;
  }
  return { kind: 'files', files };
}

/**
 * ダウンロードするフォルダを読む。書き出したことが無ければ（フォルダがあっても、版を保存する前なので）missing。
 * 書き出したことがある（published）のにフォルダが無ければ、入れ替えの途中かも
 * しれないので少し待って読み直し、それでも無ければ gone（消えたまま。待っても直らない）
 */
export async function readPublishedFolder(
  dir: string,
  published: boolean,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<PublishedFolder> {
  if (!published) return { kind: 'missing' };
  const first = await readArFolder(dir);
  if (first.kind !== 'missing') return first;
  await wait(RETRY_MS);
  const second = await readArFolder(dir);
  return second.kind === 'missing' ? { kind: 'gone' } : second;
}
