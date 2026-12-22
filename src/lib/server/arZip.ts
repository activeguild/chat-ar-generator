import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isServedFile } from './arFiles.ts';
import type { ZipEntry } from './zip.ts';

export type ArFolder =
  { kind: 'files'; files: ZipEntry[] } | { kind: 'missing' } | { kind: 'busy' };

const isNotFound = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/**
 * 書き出した AR ページのフォルダから、生成ページのサーバーが配るファイルだけを名前の順に読む。
 * フォルダが無ければ missing。一覧の後でファイルが消えたら（書き出しはフォルダごと入れ替えるため）busy
 */
export async function readArFolder(
  dir: string,
  read: (path: string) => Promise<Buffer> = readFile,
): Promise<ArFolder> {
  let names: string[];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    names = entries
      .filter((entry) => entry.isFile() && isServedFile(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (isNotFound(error)) return { kind: 'missing' };
    throw error;
  }
  const files: ZipEntry[] = [];
  for (const name of names) {
    try {
      files.push({ name, data: await read(join(dir, name)) });
    } catch (error) {
      if (isNotFound(error)) return { kind: 'busy' };
      throw error;
    }
  }
  return { kind: 'files', files };
}
