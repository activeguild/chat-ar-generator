// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { readArFile } from '../server/arFiles';
import { publishImageTracking } from './publish';
import { targetCrop } from './target';

let root: string;
let dirs: { runtimeDir: string; threeDir: string; engineDir: string };
let assets: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'publish-it-'));
  dirs = {
    runtimeDir: join(root, 'runtime'),
    threeDir: join(root, 'three'),
    engineDir: join(root, 'engine'),
  };
  assets = join(root, 'assets');
  for (const dir of [...Object.values(dirs), assets]) await mkdir(dir);
  const scripts = [
    'aim-guide.js',
    'ambient.js',
    'come-back.js',
    'context-lost.js',
    'firework-shapes.js',
    'scratch-surface.js',
    'shapes.js',
    'share-url.js',
    'spark-points.js',
    'start-trouble.js',
    'start-wait.js',
    'wake-lock.js',
    'lp-compare.js',
    'lp-countdown.js',
    'lp-scroll-in.js',
    'lp-share.js',
    'lp-start-button.js',
    'open-on-phone.js',
    'part-appear.js',
    'part-info.js',
    'part-scratch.js',
    'part-shadow.js',
    'pick-up.js',
  ];
  for (const name of ['image-tracking.css', 'ar360.css', ...scripts]) {
    await writeFile(join(dirs.runtimeDir, name), name);
  }
  // 写すファイルは、入口の image-tracking.js の import からたどって決まる
  await writeFile(
    join(dirs.runtimeDir, 'image-tracking.js'),
    scripts.map((name) => `import './${name}';`).join('\n'),
  );
  await writeFile(join(dirs.threeDir, 'three.module.js'), "export * from './three.core.js';");
  await writeFile(
    join(dirs.threeDir, 'three.core.js'),
    'export class Core { static { Core.ready = true; } }',
  );
  for (const name of ['xr.js', 'xr-tracking.js', '8thwall-licenses.txt']) {
    await writeFile(join(dirs.engineDir, name), name);
  }
  for (const name of ['image-1.jpg', 'image-1-target.png', 'image-1-guide.png', 'video-1.mp4']) {
    await writeFile(join(assets, name), name);
  }
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const target = { width: 1200, height: 1600 };

describe('publishImageTracking', () => {
  it('index.html・認識用のデータ・ランタイム・エンジン・three.js・素材を書き出す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishImageTracking({
      config: itConfig,
      target,
      outputDir,
      ...dirs,
      assetPath: (f) => join(assets, f),
    });
    expect((await readdir(outputDir)).sort()).toEqual([
      '8thwall-licenses.txt',
      'aim-guide.js',
      'ambient.js',
      'ar360.css',
      'come-back.js',
      'context-lost.js',
      'firework-shapes.js',
      'image-1-guide.png',
      'image-1-target.png',
      'image-1.jpg',
      'image-tracking.css',
      'image-tracking.js',
      'index.html',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-appear.js',
      'part-info.js',
      'part-scratch.js',
      'part-shadow.js',
      'pick-up.js',
      'qrcode.js',
      'scratch-surface.js',
      'shapes.js',
      'share-url.js',
      'spark-points.js',
      'start-trouble.js',
      'start-wait.js',
      'target.json',
      'three.core.js',
      'three.module.js',
      'video-1.mp4',
      'wake-lock.js',
      'xr-tracking.js',
      'xr.js',
    ]);
    expect(await readFile(join(outputDir, 'xr-tracking.js'), 'utf8')).toBe('xr-tracking.js');
    // iOS 16.0〜16.3 の Safari が読めない static ブロックを変換して置く（決定 59）
    const core = await readFile(join(outputDir, 'three.core.js'), 'utf8');
    // 縮小で名前と true の書き方が変わる（ar-page-fast-load.md の R1）
    expect(core).toMatch(/\.ready\s*=\s*(true|!0)/);
    expect(core).not.toMatch(/static\s*\{/);
    // 先読みの指定（modulepreload）が、書き出したフォルダに無いファイルを指さない
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    const preloaded = Array.from(
      html.matchAll(/rel="modulepreload" href="\.\/([^"?]+)\?v=\w+"/g),
      (m) => m[1],
    );
    expect(preloaded).toContain('three.core.js');
    expect(await readdir(outputDir)).toEqual(expect.arrayContaining(preloaded));
    expect(await readFile(join(outputDir, '8thwall-licenses.txt'), 'utf8')).toBe(
      '8thwall-licenses.txt',
    );
    expect(await readFile(join(outputDir, 'video-1.mp4'), 'utf8')).toBe('video-1.mp4');
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain(
      '<title>新商品のポスター</title>',
    );
    const json = JSON.parse(await readFile(join(outputDir, 'target.json'), 'utf8'));
    expect(json.imagePath).toBe('image-1-target.png');
    expect(json.properties).toEqual(targetCrop(1200, 1600));
  });

  it('ページ送りの画像（同じ画像は 1 つ）とナレーションの音声を書き出す', async () => {
    for (const name of ['image-2.png', 'image-3.png', 'audio-1.mp3']) {
      await writeFile(join(assets, name), name);
    }
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
    const outputDir = join(root, 'output', 'p2');
    await publishImageTracking({
      config: {
        ...itConfig,
        parts: [
          { type: 'slides', files: ['image-2.png', 'image-3.png', 'image-2.png'], ...at },
          { type: 'narration', file: 'audio-1.mp3', ...at },
        ],
      },
      target,
      outputDir,
      ...dirs,
      assetPath: (f) => join(assets, f),
    });
    const written = await readdir(outputDir);
    expect(written.filter((f) => /^(image-[23]|audio-)/.test(f)).sort()).toEqual([
      'audio-1.mp3',
      'image-2.png',
      'image-3.png',
    ]);
    expect(written).not.toContain('video-1.mp4');
    expect(await readFile(join(outputDir, 'audio-1.mp3'), 'utf8')).toBe('audio-1.mp3');
    // ランタイムが読む設定に、ページの順（同じ画像の 2 回目も）がそのまま入る
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain(
      '"files":["image-2.png","image-3.png","image-2.png"]',
    );
  });

  // 開発サーバーを動かしたまま新しいコードを取り込むと、サーバーのコードは前のまま、ランタイムだけが新しくなる
  it('このコードが知らないファイルをランタイムが読むようになっていても、一緒に書き出す', async () => {
    const entry = join(dirs.runtimeDir, 'image-tracking.js');
    await writeFile(entry, `${await readFile(entry, 'utf8')}\nimport { x } from './brand-new.js';`);
    await writeFile(join(dirs.runtimeDir, 'brand-new.js'), 'export const x = 1;');
    const outputDir = join(root, 'output', 'p1');
    await publishImageTracking({
      config: itConfig,
      target,
      outputDir,
      ...dirs,
      assetPath: (f) => join(assets, f),
    });
    expect(await readFile(join(outputDir, 'brand-new.js'), 'utf8')).toBe('export const x = 1;');
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toMatch(
      /"\.\/brand-new\.js":"\.\/brand-new\.js\?v=\w{10}"/,
    );
  });

  it('ランタイムが読まなくなったファイルを、このコードがまだ先読みに並べていても書き出せる', async () => {
    const entry = join(dirs.runtimeDir, 'image-tracking.js');
    const code = await readFile(entry, 'utf8');
    await writeFile(entry, code.replace("import './wake-lock.js';", ''));
    await rm(join(dirs.runtimeDir, 'wake-lock.js'));
    const outputDir = join(root, 'output', 'p1');
    await publishImageTracking({
      config: itConfig,
      target,
      outputDir,
      ...dirs,
      assetPath: (f) => join(assets, f),
    });
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    expect(html).not.toMatch(/href="\.\/wake-lock\.js/);
    expect(html).not.toContain('"./wake-lock.js"');
    expect(html).toMatch(/href="\.\/pick-up\.js\?v=/);
  });

  it('ランタイムが読むファイルが無ければ（取り込みの途中など）例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    const input = { target, outputDir, ...dirs, assetPath: (f: string) => join(assets, f) };
    await publishImageTracking({ ...input, config: itConfig });
    await rm(join(dirs.runtimeDir, 'wake-lock.js'));
    await expect(
      publishImageTracking({ ...input, config: { ...itConfig, title: 'new' } }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(dirs.runtimeDir, 'wake-lock.js') });
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('新商品のポスター');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('素材が無ければ例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    const input = { config: itConfig, target, outputDir, ...dirs };
    await publishImageTracking({ ...input, assetPath: (f) => join(assets, f) });
    await rm(join(assets, 'video-1.mp4'));
    await expect(
      publishImageTracking({
        ...input,
        config: { ...itConfig, title: 'new' },
        assetPath: (f) => join(assets, f),
      }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(assets, 'video-1.mp4') });
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('新商品のポスター');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });
});

describe('同梱したエンジンのライセンス表記（vendor/8thwall/8thwall-licenses.txt）', () => {
  const MIT = 'Permission is hereby granted, free of charge';
  const ZERO_BSD = 'Permission to use, copy, modify, and/or distribute this software';
  const PINNED =
    'https://github.com/8thwall/8thwall/blob/ca19df562879772ce77a3a3797384b7de51462f9/';

  /** 「=」の行で囲んだ見出しごとに、本文を引けるようにする */
  async function sections(): Promise<Map<string, string>> {
    const text = await readFile(
      join(process.cwd(), 'vendor', '8thwall', '8thwall-licenses.txt'),
      'utf8',
    );
    const parts = text.split(/^={78}$/m).slice(1);
    const map = new Map<string, string>();
    for (let i = 0; i + 1 < parts.length; i += 2) {
      map.set((parts[i] as string).trim(), parts[i + 1] as string);
    }
    return map;
  }

  it.each([
    ['8th Wall engine', 'Copyright 2026 Niantic Spatial, Inc.', MIT],
    ['activeguild/8thwall-react-three-fiber', 'Copyright (c) 2026 j1ngzoue', MIT],
    ['capnp-ts 0.2.4', 'Copyright (c) 2017 Julián Díaz (jdiaz5513)', MIT],
    ['debug 2.6.9', 'Copyright (c) 2014 TJ Holowaychuk <tj@vision-media.ca>', MIT],
    ['ms 2.0.0', 'Copyright (c) 2016 Zeit, Inc.', MIT],
    ['format 0.2.2', 'Copyright 2010 - 2014 Sami Samhuri', MIT],
    ['obtain-unicode 0.0.5', 'Copyright (c) 2015 Jxck', MIT],
    ['utf8-encoding 0.1.2', 'Copyright (c) 2015 Jxck', MIT],
    ['tslib 1.14.1', 'Copyright (c) Microsoft Corporation.', ZERO_BSD],
    ['ua-parser-js 2.0.0-alpha.2', 'Copyright (c) 2012-2023 Faisal Salman', MIT],
    ['uuid 3.4.0', 'Copyright (c) 2010-2016 Robert Kieffer and other contributors', MIT],
    [
      '51 Degrees',
      'Copyright 2022 51 Degrees Mobile Experts Limited',
      'Mozilla Public License, v. 2.0',
    ],
  ])('「%s」の節に著作権表示とライセンス文がある', async (title, copyright, license) => {
    const found = [...(await sections())].filter(([heading]) => heading.startsWith(title));
    expect(found).toHaveLength(1);
    const body = (found[0] as [string, string])[1];
    expect(body).toContain(copyright);
    expect(body).toContain(license);
  });

  it('MPL 2.0 の 51 Degrees のコードと WebAssembly の部分のソースの場所を、コミットを固定した URL で案内する', async () => {
    const text = await readFile(
      join(process.cwd(), 'vendor', '8thwall', '8thwall-licenses.txt'),
      'utf8',
    );
    expect(text).toContain(`${PINNED}reality/app/xr/js/src/devices/getRenderer.js`);
    expect(text).toContain(
      'https://github.com/8thwall/8thwall/tree/ca19df562879772ce77a3a3797384b7de51462f9',
    );
    expect(text).not.toMatch(/github\.com\/8thwall\/8thwall\/(blob|tree)\/main/);
    expect(text).toContain('WebAssembly parts of xr.js and xr-tracking.js');
  });
});

describe('書き出したファイルを配る経路', () => {
  it('書き出したファイルは、どれも /ar/<ID>/<名前> で開ける', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const outputRoot = join(root, 'output');
    await publishImageTracking({
      config: itConfig,
      target,
      outputDir: join(outputRoot, id),
      ...dirs,
      assetPath: (f) => join(assets, f),
    });
    const names = await readdir(join(outputRoot, id));
    expect(names).toContain('8thwall-licenses.txt');
    for (const name of names) {
      expect((await readArFile(outputRoot, `/ar/${id}/${name}`)).kind).toBe('file');
    }
  });
});
