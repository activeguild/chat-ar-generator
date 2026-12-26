// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadGuard } from './loadGuard';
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

  it('同梱する three.js を縮小し、2 つの合計を 1MB 以下にする（ライセンスの表示と、外に出す名前は変えない）', async () => {
    const three = join(process.cwd(), 'node_modules', 'three', 'build');
    await copyThree(three, join(root, 'out'));
    let total = 0;
    for (const name of ['three.module.js', 'three.core.js']) {
      const code = await readFile(join(root, 'out', name), 'utf8');
      total += Buffer.byteLength(code);
      expect(code).toContain('Three.js Authors');
      expect(code).toContain('SPDX-License-Identifier: MIT');
      const as = async (target: string | string[]) =>
        (await transform(code, { target, format: 'esm', loader: 'js' })).code;
      expect((await as([...SCRIPT_TARGET])) === (await as('esnext'))).toBe(true);
      const names = async (folder: string) =>
        Object.keys(await import(/* @vite-ignore */ pathToFileURL(join(folder, name)).href)).sort();
      expect(await names(join(root, 'out'))).toEqual(await names(three));
    }
    expect(total).toBeLessThanOrEqual(1_000_000);
  });
});

describe('ランタイム（runtime/*.js）', () => {
  // ランタイムは変換せずに配るので、iOS 16.0 の Safari 向けに変換しても変わらない書き方だけを使う
  const runtimeDir = join(process.cwd(), 'runtime');
  it.each([
    'aim-guide.js',
    'ambient-sound.js',
    'ambient.js',
    'ar360.js',
    'auto-look.js',
    'image-tracking.js',
    'image-tracking-editor.js',
    'clear-sound.js',
    'come-back.js',
    'context-lost.js',
    'find-hint.js',
    'firework-shapes.js',
    'found-light.js',
    'found-list.js',
    'frame-pace.js',
    'hand-fingers.js',
    'link-line.js',
    'look-hint.js',
    'lp-compare.js',
    'lp-countdown.js',
    'lp-editor.js',
    'lp-scenery.js',
    'lp-scroll-in.js',
    'lp-share.js',
    'lp-start-button.js',
    'open-on-phone.js',
    'part-appear.js',
    'part-info.js',
    'part-scratch.js',
    'part-shadow.js',
    'photo-frame.js',
    'photo-paper.js',
    'photo-qr-load.js',
    'photo-qr.js',
    'photo-timer.js',
    'pick-up.js',
    'press-sound.js',
    'scene-editor.js',
    'scene-sound.js',
    'scenery-tour.js',
    'scratch-surface.js',
    'scratch.js',
    'shapes.js',
    'share-url.js',
    'spark-points.js',
    'start-trouble.js',
    'start-wait.js',
    'tap-burst.js',
    'tap-sound.js',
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
      'aim-guide.js',
      'ambient-sound.js',
      'ambient.js',
      'ar360.js',
      'auto-look.js',
      'clear-sound.js',
      'come-back.js',
      'context-lost.js',
      'find-hint.js',
      'firework-shapes.js',
      'found-light.js',
      'found-list.js',
      'frame-pace.js',
      'hand-fingers.js',
      'image-tracking-editor.js',
      'image-tracking.js',
      'link-line.js',
      'look-hint.js',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-editor.js',
      'lp-scenery.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-appear.js',
      'part-info.js',
      'part-scratch.js',
      'part-shadow.js',
      'photo-frame.js',
      'photo-paper.js',
      'photo-qr-load.js',
      'photo-qr.js',
      'photo-timer.js',
      'pick-up.js',
      'press-sound.js',
      'scene-editor.js',
      'scene-sound.js',
      'scenery-tour.js',
      'scratch-surface.js',
      'scratch.js',
      'shapes.js',
      'share-url.js',
      'spark-points.js',
      'start-trouble.js',
      'start-wait.js',
      'tap-burst.js',
      'tap-sound.js',
      'wake-lock.js',
    ]);
  });
});

describe('読み込めないときの見張り（ar-load-trouble.md）', () => {
  it('ES モジュールを知らないブラウザでも読める書き方（ES5）だけを使う', async () => {
    const code = loadGuard(['ar360.js']).match(/<script>([\s\S]*)<\/script>/)?.[1] ?? '';
    expect(code).toContain('fail()');
    const [asIs, es5] = await Promise.all(
      ['esnext', 'es5'].map((target) => transform(code, { target, charset: 'utf8' })),
    );
    // ES5 に無い書き方があると、変換で形が変わるか失敗する
    expect(es5?.code).toBe(asIs?.code);
  });
});
