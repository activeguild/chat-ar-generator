// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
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
  for (const name of ['image-tracking.js', 'image-tracking.css', 'ar360.css', 'ambient.js']) {
    await writeFile(join(dirs.runtimeDir, name), name);
  }
  for (const name of ['three.module.js', 'three.core.js']) {
    await writeFile(join(dirs.threeDir, name), name);
  }
  for (const name of ['xr.js', 'xr-tracking.js', '8thwall-LICENSES.txt']) {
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
      '8thwall-LICENSES.txt',
      'ambient.js',
      'ar360.css',
      'image-1-guide.png',
      'image-1-target.png',
      'image-1.jpg',
      'image-tracking.css',
      'image-tracking.js',
      'index.html',
      'target.json',
      'three.core.js',
      'three.module.js',
      'video-1.mp4',
      'xr-tracking.js',
      'xr.js',
    ]);
    expect(await readFile(join(outputDir, 'xr-tracking.js'), 'utf8')).toBe('xr-tracking.js');
    expect(await readFile(join(outputDir, '8thwall-LICENSES.txt'), 'utf8')).toBe(
      '8thwall-LICENSES.txt',
    );
    expect(await readFile(join(outputDir, 'video-1.mp4'), 'utf8')).toBe('video-1.mp4');
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain(
      '<title>新商品のポスター</title>',
    );
    const json = JSON.parse(await readFile(join(outputDir, 'target.json'), 'utf8'));
    expect(json.imagePath).toBe('image-1-target.png');
    expect(json.properties).toEqual(targetCrop(1200, 1600));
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

describe('同梱したエンジンのライセンス表記（vendor/8thwall/8thwall-LICENSES.txt）', () => {
  it('エンジン・取得元・中のライブラリの著作権表示とライセンス文、MPL 2.0 の案内が入っている', async () => {
    const text = await readFile(
      join(process.cwd(), 'vendor', '8thwall', '8thwall-LICENSES.txt'),
      'utf8',
    );
    for (const notice of [
      'Copyright 2026 Niantic Spatial, Inc.',
      'Copyright (c) 2026 j1ngzoue',
      'Copyright (c) 2017 Julián Díaz (jdiaz5513)',
      'Copyright (c) 2014 TJ Holowaychuk <tj@vision-media.ca>',
      'Copyright (c) 2016 Zeit, Inc.',
      'Copyright 2010 - 2014 Sami Samhuri',
      'Copyright (c) 2015 Jxck',
      'Copyright (c) Microsoft Corporation.',
      'Copyright (c) 2012-2023 Faisal Salman',
      'Copyright (c) 2010-2016 Robert Kieffer and other contributors',
      'Copyright 2022 51 Degrees Mobile Experts Limited',
      'Mozilla Public License, v. 2.0',
      'https://github.com/8thwall/8thwall',
    ]) {
      expect(text).toContain(notice);
    }
    expect(text).toContain('Permission is hereby granted, free of charge');
    expect(text).toContain('Permission to use, copy, modify, and/or distribute this software');
  });
});
