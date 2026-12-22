import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isServedFile } from './arFiles.ts';
import type { ZipEntry } from './zip.ts';

export type ArFolder =
  { kind: 'files'; files: ZipEntry[] } | { kind: 'missing' } | { kind: 'busy' };

const isNotFound = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** フォルダの識別（inode）と、配るファイルの名前の一覧（名前の順） */
async function snapshot(dir: string): Promise<{ ino: number; names: string[] }> {
  const { ino } = await stat(dir);
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && isServedFile(entry.name))
    .map((entry) => entry.name)
    .sort();
  return { ino, names };
}

/**
 * 書き出した AR ページのフォルダから、生成ページのサーバーが配るファイルだけを名前の順に読む。
 * フォルダが無ければ missing。書き出しはフォルダを消してから作り直したものと入れ替えるので、
 * 読み終えた後もフォルダと一覧が読む前と同じで、index.html があるときだけ files を返し、それ以外は busy
 * （途中まで消したフォルダや、2 つの版が混ざったものを渡さない）
 */
export async function readArFolder(
  dir: string,
  read: (path: string) => Promise<Buffer> = readFile,
): Promise<ArFolder> {
  let before: { ino: number; names: string[] };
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
    if (after.ino !== before.ino || after.names.join('/') !== before.names.join('/')) {
      return { kind: 'busy' };
    }
  } catch (error) {
    if (isNotFound(error)) return { kind: 'busy' };
    throw error;
  }
  return { kind: 'files', files };
}
