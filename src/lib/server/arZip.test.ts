// @vitest-environment node
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readArFolder, readPublishedFolder } from './arZip';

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

  it('index.html が無い（消している途中・空のフォルダ）なら busy', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'ar360.js'), 'js');
    expect(await readArFolder(out)).toEqual({ kind: 'busy' });
    await rm(join(out, 'ar360.js'));
    expect(await readArFolder(out)).toEqual({ kind: 'busy' });
  });

  it('読んでいる間にファイルの一覧が変わったら busy', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const read = vi.fn(async (path: string) => {
      const data = await readFile(path);
      await writeFile(join(out, 'shapes.js'), 'b');
      return data;
    });
    expect(await readArFolder(out, read)).toEqual({ kind: 'busy' });
  });

  it('読んでいる間にフォルダごと入れ替わったら（同じ名前のファイルでも）busy', async () => {
    const out = join(dir, 'out');
    const staging = join(dir, 'out.tmp');
    await mkdir(out);
    await mkdir(staging);
    for (const folder of [out, staging]) await writeFile(join(folder, 'index.html'), 'a');
    const read = vi.fn(async (path: string) => {
      const data = await readFile(path);
      await rm(out, { recursive: true });
      await rename(staging, out);
      return data;
    });
    expect(await readArFolder(out, read)).toEqual({ kind: 'busy' });
  });

  it('読み終えた後でフォルダが消えたら busy', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const read = vi.fn(async (path: string) => {
      const data = await readFile(path);
      await rm(out, { recursive: true });
      return data;
    });
    expect(await readArFolder(out, read)).toEqual({ kind: 'busy' });
  });

  it('読んでいる間にフォルダの中身が書き換わったら（配らないファイルでも）busy', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const read = vi.fn(async (path: string) => {
      const data = await readFile(path);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await writeFile(join(out, '.marker'), 'x');
      await rm(join(out, '.marker'));
      return data;
    });
    expect(await readArFolder(out, read)).toEqual({ kind: 'busy' });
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

describe('readPublishedFolder', () => {
  it('フォルダがあれば、そのまま読む', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const wait = vi.fn(async () => {});
    expect(await readPublishedFolder(out, true, wait)).toEqual({
      kind: 'files',
      files: [{ name: 'index.html', data: Buffer.from('a') }],
    });
    expect(wait).not.toHaveBeenCalled();
  });

  it('書き出したことが無ければ、フォルダがあっても読まずに missing（待たない）', async () => {
    const out = join(dir, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'a');
    const wait = vi.fn(async () => {});
    expect(await readPublishedFolder(out, false, wait)).toEqual({ kind: 'missing' });
    expect(wait).not.toHaveBeenCalled();
  });

  it('書き出したことが無く、フォルダが無ければ missing（待たない）', async () => {
    const wait = vi.fn(async () => {});
    expect(await readPublishedFolder(join(dir, 'none'), false, wait)).toEqual({ kind: 'missing' });
    expect(wait).not.toHaveBeenCalled();
  });

  it('書き出したことがあるのにフォルダが無ければ、少し待って読み直す。現れたら読む', async () => {
    const out = join(dir, 'out');
    const wait = vi.fn(async () => {
      await mkdir(out);
      await writeFile(join(out, 'index.html'), 'b');
    });
    expect(await readPublishedFolder(out, true, wait)).toEqual({
      kind: 'files',
      files: [{ name: 'index.html', data: Buffer.from('b') }],
    });
    expect(wait).toHaveBeenCalledWith(500);
  });

  it('待っても無ければ gone（消えたまま。待っても直らない）', async () => {
    const wait = vi.fn(async () => {});
    expect(await readPublishedFolder(join(dir, 'none'), true, wait)).toEqual({ kind: 'gone' });
    expect(wait).toHaveBeenCalledTimes(1);
  });

  it('既定の待ち方は、本当に時間を待つ', async () => {
    const started = Date.now();
    expect(await readPublishedFolder(join(dir, 'none'), true)).toEqual({ kind: 'gone' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(450);
  });
});
