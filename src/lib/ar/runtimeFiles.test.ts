// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyRuntime } from './runtimeFiles';

let root: string;
let from: string;
let to: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'runtime-files-'));
  from = join(root, 'runtime');
  to = join(root, 'out');
  await mkdir(from);
  await mkdir(to);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const write = async (files: Record<string, string>) => {
  for (const [name, code] of Object.entries(files)) await writeFile(join(from, name), code);
};

describe('copyRuntime', () => {
  it('入口の JavaScript が import するファイルを、その先が import するものまで写す', async () => {
    const entry = [
      "import { a } from './a.js';",
      "import * as b from './b.js';",
      'import {',
      '  c,',
      "} from './long-name.js';",
      "import './side-effect.js';",
    ].join('\n');
    await write({
      'main.js': entry,
      'a.js': "export { d } from './d.js';",
      'b.js': 'export const b = 1;',
      'long-name.js': 'export const c = 1;',
      'side-effect.js': '',
      'd.js': 'export const d = 1;',
      'unused.js': '',
    });
    await copyRuntime(from, to, 'main.js');
    expect((await readdir(to)).sort()).toEqual([
      'a.js',
      'b.js',
      'd.js',
      'long-name.js',
      'main.js',
      'side-effect.js',
    ]);
    expect(await readFile(join(to, 'main.js'), 'utf8')).toBe(entry);
    expect(await readFile(join(to, 'd.js'), 'utf8')).toBe('export const d = 1;');
  });

  it('互いに import し合っていても終わる', async () => {
    await write({
      'main.js': "import { a } from './a.js';\nexport const m = 1;",
      'a.js': "import { m } from './main.js';\nexport const a = 1;",
    });
    await copyRuntime(from, to, 'main.js');
    expect((await readdir(to)).sort()).toEqual(['a.js', 'main.js']);
  });

  it('import() で読むもの（編集画面だけで使う）と、コメントの中の import は写さない', async () => {
    await write({
      'main.js': [
        "// import { x } from './comment.js';",
        "if (editor) import('./lp-editor.js');",
        "import * as THREE from 'three';",
      ].join('\n'),
      'lp-editor.js': '',
      'comment.js': '',
    });
    await copyRuntime(from, to, 'main.js');
    expect(await readdir(to)).toEqual(['main.js']);
  });

  it('import するファイルが無ければ例外にする', async () => {
    await write({ 'main.js': "import { a } from './missing.js';" });
    await expect(copyRuntime(from, to, 'main.js')).rejects.toMatchObject({
      code: 'ENOENT',
      path: join(from, 'missing.js'),
    });
  });
});
