// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readArFolder } from './arZip';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'arzip-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('readArFolder', () => {
  it('生成ページのサーバーが配るファイルだけを、名前の順に 返す', async () => {
    const out = join(dir, 'out');
    await mkdir(join(out, 'sub.js'), { recursive: true });
    const files: Record<string, string> = {
      'index.html': '<html>',
      'ar360.js': 'js',
      'image-1.png': 'png',
      'target.json': '{}',
      '8thwall-licenses.txt': 'license',
      'notes.md': 'x',
      '.DS_Store': 'x',
      'Upper.js': 'x',
    };
    for (const [name, body] of Object.entries(files)) await writeFile(join(out, name), body);
    const result = await readArFolder(out);
    if (result.kind !== 'files') throw new Error(result.kind);
    expect(result.files.map((e) => [e.name, e.data.toString()])).toEqual([
      ['8thwall-licenses.txt', 'license'],
      ['ar360.js', 'js'],
      ['image-1.png', 'png'],
      ['index.html', '<html>'],
      ['target.json', '{}'],
    ]);
  });

  it('フォルダが無ければ missing', async () => {
    expect(await readArFolder(join(dir, 'none'))).toEqual({ kind: 'missing' });
  });

  it('一覧を読んだ後にファイルが消えたら（書き出しの入れ替え中）busy', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const read = vi.fn(async (path: string) => {
      await rm(out, { recursive: true });
      return readFile(path);
    });
    expect(await readArFolder(out, read)).toEqual({ kind: 'busy' });
    expect(read).toHaveBeenCalledWith(join(out, 'index.html'));
  });

  it('ENOENT 以外の読めない理由は、そのまま投げる', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const read = vi.fn(async () => {
      throw Object.assign(new Error('EACCES: denied'), { code: 'EACCES' });
    });
    await expect(readArFolder(out, read)).rejects.toThrow('EACCES: denied');
  });

  it('フォルダの一覧を ENOENT 以外の理由で読めなければ、そのまま投げる', async () => {
    const file = join(dir, 'file');
    await writeFile(file, 'x');
    await expect(readArFolder(file)).rejects.toThrow(/ENOTDIR/);
  });
});
