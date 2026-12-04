// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
import { publishAr360 } from './publish';

let root: string;
let sources: { runtimeDir: string; threeDir: string };

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'publish-'));
  sources = { runtimeDir: join(root, 'runtime'), threeDir: join(root, 'three') };
  await mkdir(sources.runtimeDir);
  await mkdir(sources.threeDir);
  await writeFile(join(sources.runtimeDir, 'ar360.js'), 'runtime');
  await writeFile(join(sources.runtimeDir, 'ar360.css'), 'css');
  await writeFile(join(sources.threeDir, 'three.module.js'), 'module');
  await writeFile(join(sources.threeDir, 'three.core.js'), 'core');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const procedural: Ar360Config = {
  title: 't',
  description: '',
  background: {
    type: 'procedural',
    sky: { top: '#000000', middle: '#111111', horizon: '#222222' },
    stars: 0,
    celestial: 'none',
    celestialAzimuth: 0,
    mountains: { far: '#333333', near: '#444444' },
    ground: '#555555',
    gridLine: '#666666',
  },
  objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
  layout: { type: 'ring', distance: 5 },
  lp: {
    layout: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    heading: 'LP の見出し',
    body: 'LP の本文',
    button: '始める',
    showHowTo: true,
  },
  ui: {
    compass: 'top',
    viewToggle: 'bottom',
    sound: 'bottom',
    recenter: 'bottom',
    counter: 'top',
    reticle: true,
  },
  features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
};

describe('publishAr360', () => {
  it('index.html・ランタイム・three.js をフォルダに書き出す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: procedural, outputDir, ...sources, pano: null });
    expect((await readdir(outputDir)).sort()).toEqual([
      'ar360.css',
      'ar360.js',
      'index.html',
      'three.core.js',
      'three.module.js',
    ]);
    expect(await readFile(join(outputDir, 'ar360.js'), 'utf8')).toBe('runtime');
    expect(await readFile(join(outputDir, 'three.core.js'), 'utf8')).toBe('core');
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('<title>t</title>');
  });

  it('画像の背景ならアップロードした画像を設定のファイル名で置く', async () => {
    const outputDir = join(root, 'output', 'p1');
    const panoPath = join(root, 'upload.png');
    await writeFile(panoPath, 'png');
    const config: Ar360Config = {
      ...procedural,
      background: { type: 'image', file: 'pano-2.png' },
    };
    await publishAr360({ config, outputDir, ...sources, pano: panoPath });
    expect(await readFile(join(outputDir, 'pano-2.png'), 'utf8')).toBe('png');
  });

  it('画像の背景なのに画像が無ければ書き出さない', async () => {
    const outputDir = join(root, 'output', 'p1');
    const config: Ar360Config = {
      ...procedural,
      background: { type: 'image', file: 'pano-1.jpg' },
    };
    await expect(publishAr360({ config, outputDir, ...sources, pano: null })).rejects.toThrow(
      '360 度画像がまだアップロードされていません',
    );
  });

  it('書き出し直すと前の内容（使わなくなった画像）を残さない', async () => {
    const outputDir = join(root, 'output', 'p1');
    const panoPath = join(root, 'upload.jpg');
    await writeFile(panoPath, 'jpg');
    const image: Ar360Config = { ...procedural, background: { type: 'image', file: 'pano-1.jpg' } };
    await publishAr360({ config: image, outputDir, ...sources, pano: panoPath });
    await publishAr360({ config: procedural, outputDir, ...sources, pano: panoPath });
    expect(await readdir(outputDir)).not.toContain('pano-1.jpg');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('材料が無いときは例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: procedural, outputDir, ...sources, pano: null });
    await rm(join(sources.threeDir, 'three.core.js'));
    await expect(
      publishAr360({ config: { ...procedural, title: 'new' }, outputDir, ...sources, pano: null }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(sources.threeDir, 'three.core.js') });
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('<title>t</title>');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('前回の書き出しが途中で残した作業フォルダがあっても、それを捨てて書き出す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await mkdir(join(`${outputDir}.tmp`, 'old'), { recursive: true });
    await writeFile(join(`${outputDir}.tmp`, 'old', 'stale.txt'), 'x');
    await publishAr360({ config: procedural, outputDir, ...sources, pano: null });
    expect(await readdir(outputDir)).not.toContain('old');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });
});
