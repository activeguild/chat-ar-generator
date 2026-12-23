// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyThree, SCRIPT_TARGET } from './oldSafari';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'old-safari-'));
  await mkdir(join(root, 'three'));
  await mkdir(join(root, 'out'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('copyThree', () => {
  it('three.js を iOS 16.0 の Safari が読める書き方にして写す（クラスの static ブロックを無くす）', async () => {
    await writeFile(
      join(root, 'three', 'three.core.js'),
      '/**\n * @license\n * Copyright 2010-2026 Three.js Authors\n */\nexport class Vector3 { static { Vector3.prototype.isVector3 = true; } }\n',
    );
    await writeFile(
      join(root, 'three', 'three.module.js'),
      "import { Vector3 } from './three.core.js';\nexport { Vector3 };\n",
    );
    await copyThree(join(root, 'three'), join(root, 'out'));
    expect((await readdir(join(root, 'out'))).sort()).toEqual(['three.core.js', 'three.module.js']);
    const core = await readFile(join(root, 'out', 'three.core.js'), 'utf8');
    expect(core).not.toMatch(/static\s*\{/);
    expect(core).toMatch(/isVector3\s*=\s*(true|!0)/);
    expect(core).toContain('export');
    // MIT のライセンスの表示を残す
    expect(core).toContain('Copyright 2010-2026 Three.js Authors');
    const module = await readFile(join(root, 'out', 'three.module.js'), 'utf8');
    expect(module).toMatch(/from\s*"\.\/three\.core\.js"/);
  });

  it('three.js のファイルが無ければ、そのまま失敗する', async () => {
    await expect(copyThree(join(root, 'three'), join(root, 'out'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('同梱する three.js は、変換すると static ブロックが無くなる（変換が要る書き方を含む）', async () => {
    const three = join(process.cwd(), 'node_modules', 'three', 'build');
    expect(await readFile(join(three, 'three.core.js'), 'utf8')).toMatch(/static\s*\{/);
    await copyThree(three, join(root, 'out'));
    expect(await readFile(join(root, 'out', 'three.core.js'), 'utf8')).not.toMatch(/static\s*\{/);
  });

  it('同梱する three.js を縮小し、2 つの合計を 800KB 以下にする（ライセンスの表示と、外に出す名前は変えない）', async () => {
    const three = join(process.cwd(), 'node_modules', 'three', 'build');
    await copyThree(three, join(root, 'out'));
    const files = await Promise.all(
      ['three.module.js', 'three.core.js'].map((name) => readFile(join(root, 'out', name))),
    );
    expect(files.reduce((total, file) => total + file.length, 0)).toBeLessThanOrEqual(800_000);
    for (const file of files) {
      expect(file.toString()).toContain('Three.js Authors');
      expect(file.toString()).toContain('SPDX-License-Identifier: MIT');
    }
    const load = (folder: string): Promise<Record<string, unknown>> =>
      import(/* @vite-ignore */ pathToFileURL(join(folder, 'three.module.js')).href);
    const [original, copied] = await Promise.all([load(three), load(join(root, 'out'))]);
    expect(Object.keys(copied).sort()).toEqual(Object.keys(original).sort());
  });
});

describe('ランタイム（runtime/*.js）', () => {
  // ランタイムは変換せずに配るので、iOS 16.0 の Safari 向けに変換しても変わらない書き方だけを使う
  const runtimeDir = join(process.cwd(), 'runtime');
  it.each([
    'ambient.js',
    'ar360.js',
    'image-tracking.js',
    'image-tracking-editor.js',
    'lp-editor.js',
    'lp-share.js',
    'scene-editor.js',
    'shapes.js',
    'tap-burst.js',
    'wake-lock.js',
  ])('%s は iOS 16.0 の Safari 向けに変換しても変わらない', async (name) => {
    const code = await readFile(join(runtimeDir, name), 'utf8');
    const as = async (target: string | string[]) =>
      (await transform(code, { target, format: 'esm', loader: 'js' })).code;
    expect(await as([...SCRIPT_TARGET])).toBe(await as('esnext'));
  });

  it('ランタイムのファイルをすべて確かめている', async () => {
    const files = (await readdir(runtimeDir)).filter((f) => f.endsWith('.js')).sort();
    expect(files).toEqual([
      'ambient.js',
      'ar360.js',
      'image-tracking-editor.js',
      'image-tracking.js',
      'lp-editor.js',
      'lp-share.js',
      'scene-editor.js',
      'shapes.js',
      'tap-burst.js',
      'wake-lock.js',
    ]);
  });
});
