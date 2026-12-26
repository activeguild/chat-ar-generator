// @vitest-environment node
import * as fs from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ar360Config } from './config';
import { publishAr360, replaceFolder } from './publish';

const fsLog = vi.hoisted(() => [] as string[][]);
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    rename: vi.fn((from: string, to: string) => {
      fsLog.push(['rename', from, to]);
      return actual.rename(from, to);
    }),
    rm: vi.fn((path: string, options?: Parameters<typeof actual.rm>[1]) => {
      fsLog.push(['rm', path]);
      return actual.rm(path, options);
    }),
  };
});

// 写すファイルは、入口の ar360.js の import からたどって決まる
const RUNTIME = [
  'ambient.js',
  'clear-sound.js',
  'come-back.js',
  'context-lost.js',
  'find-hint.js',
  'firework-shapes.js',
  'found-list.js',
  'shapes.js',
  'share-url.js',
  'spark-points.js',
  'wake-lock.js',
  'lp-compare.js',
  'lp-countdown.js',
  'lp-scroll-in.js',
  'lp-share.js',
  'lp-start-button.js',
  'open-on-phone.js',
  'tap-burst.js',
  'tap-sound.js',
  'photo-timer.js',
  'photo-frame.js',
  'photo-paper.js',
  'photo-qr-load.js',
  'photo-qr.js',
  'part-info.js',
  'pick-up.js',
  'scenery-tour.js',
  'scratch-surface.js',
  'scratch.js',
  'ambient-sound.js',
  'auto-look.js',
  'frame-pace.js',
  'link-line.js',
  'look-hint.js',
]
  .map((name) => `import './${name}';`)
  .join('\n');

let root: string;
let sources: { runtimeDir: string; threeDir: string; scenesDir: string };

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'publish-'));
  sources = {
    runtimeDir: join(root, 'runtime'),
    threeDir: join(root, 'three'),
    scenesDir: join(root, 'scenes'),
  };
  await mkdir(sources.scenesDir);
  await writeFile(join(sources.scenesDir, 'magic-forest.jpg'), 'magic-forest');
  await writeFile(join(sources.scenesDir, 'beach-day.jpg'), 'beach-day');
  await writeFile(join(sources.scenesDir, 'magic-forest-preview.jpg'), 'rough forest');
  await writeFile(join(sources.scenesDir, 'beach-day-preview.jpg'), 'rough beach');
  await writeFile(join(sources.scenesDir, 'underwater-reef.jpg'), 'reef');
  await writeFile(join(sources.scenesDir, 'underwater-reef-preview.jpg'), 'rough reef');
  await mkdir(sources.runtimeDir);
  await mkdir(sources.threeDir);
  await writeFile(join(sources.runtimeDir, 'ar360.js'), RUNTIME);
  await writeFile(join(sources.runtimeDir, 'ar360.css'), 'css');
  await writeFile(join(sources.runtimeDir, 'ambient.js'), 'ambient');
  await writeFile(join(sources.runtimeDir, 'come-back.js'), 'come-back');
  await writeFile(join(sources.runtimeDir, 'context-lost.js'), 'context-lost');
  await writeFile(join(sources.runtimeDir, 'find-hint.js'), 'find-hint');
  await writeFile(join(sources.runtimeDir, 'firework-shapes.js'), 'firework-shapes');
  await writeFile(join(sources.runtimeDir, 'found-list.js'), 'found-list');
  await writeFile(join(sources.runtimeDir, 'shapes.js'), 'shapes');
  await writeFile(join(sources.runtimeDir, 'share-url.js'), 'share-url');
  await writeFile(join(sources.runtimeDir, 'spark-points.js'), 'spark-points');
  await writeFile(join(sources.runtimeDir, 'wake-lock.js'), 'wake-lock');
  await writeFile(join(sources.runtimeDir, 'lp-compare.js'), 'lp-compare');
  await writeFile(join(sources.runtimeDir, 'lp-countdown.js'), 'lp-countdown');
  await writeFile(join(sources.runtimeDir, 'lp-scroll-in.js'), 'lp-scroll-in');
  await writeFile(join(sources.runtimeDir, 'lp-share.js'), 'lp-share');
  await writeFile(join(sources.runtimeDir, 'lp-start-button.js'), 'lp-start-button');
  await writeFile(join(sources.runtimeDir, 'open-on-phone.js'), 'open-on-phone');
  await writeFile(join(sources.runtimeDir, 'tap-burst.js'), 'tap-burst');
  await writeFile(join(sources.runtimeDir, 'tap-sound.js'), 'tap-sound');
  await writeFile(join(sources.runtimeDir, 'clear-sound.js'), 'clear-sound');
  await writeFile(join(sources.runtimeDir, 'photo-timer.js'), 'photo-timer');
  await writeFile(join(sources.runtimeDir, 'photo-frame.js'), 'photo-frame');
  await writeFile(join(sources.runtimeDir, 'photo-paper.js'), 'photo-paper');
  await writeFile(join(sources.runtimeDir, 'photo-qr.js'), 'photo-qr');
  await writeFile(join(sources.runtimeDir, 'photo-qr-load.js'), 'photo-qr-load');
  await writeFile(join(sources.runtimeDir, 'part-info.js'), 'part-info');
  await writeFile(join(sources.runtimeDir, 'pick-up.js'), 'pick-up');
  await writeFile(join(sources.runtimeDir, 'scenery-tour.js'), 'scenery-tour');
  await writeFile(join(sources.runtimeDir, 'scratch.js'), 'scratch');
  await writeFile(join(sources.runtimeDir, 'scratch-surface.js'), 'scratch-surface');
  await writeFile(join(sources.runtimeDir, 'ambient-sound.js'), 'ambient-sound');
  await writeFile(join(sources.runtimeDir, 'auto-look.js'), 'auto-look');
  await writeFile(join(sources.runtimeDir, 'link-line.js'), 'link-line');
  await writeFile(join(sources.runtimeDir, 'frame-pace.js'), 'frame-pace');
  await writeFile(join(sources.runtimeDir, 'look-hint.js'), 'look-hint');
  await writeFile(join(sources.threeDir, 'three.module.js'), 'module');
  await writeFile(
    join(sources.threeDir, 'three.core.js'),
    'export class Core { static { Core.ready = true; } }',
  );
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const scenery: Ar360Config = {
  title: 't',
  description: '',
  background: { type: 'scene', scene: 'magic-forest' },
  objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
  layout: { type: 'ring', distance: 5 },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'LP の見出し', size: 'large' },
      { type: 'text', text: 'LP の本文' },
      { type: 'howTo' },
      { type: 'button', text: '始める' },
    ],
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

const noAssets = (file: string): string => {
  throw new Error(`使わないはずの画像 ${file}`);
};

describe('publishAr360', () => {
  it('全部見つけたときの景色の画像も、効くときだけ入れる（find-game-clear-scene.md の R7）', async () => {
    const scenesFor = async (features: Partial<Ar360Config['features']>) => {
      const outputDir = join(root, 'output', 'clear');
      const config = { ...scenery, features: { ...scenery.features, ...features } };
      await publishAr360({ config, outputDir, ...sources, assetPath: noAssets });
      return (await readdir(outputDir)).filter((name) => name.startsWith('scene-')).sort();
    };
    const forest = ['scene-magic-forest-preview.jpg', 'scene-magic-forest.jpg'];
    expect(await scenesFor({ findGame: true, clearScene: 'beach-day' })).toEqual([
      'scene-beach-day-preview.jpg',
      'scene-beach-day.jpg',
      ...forest,
    ]);
    const image = await readFile(join(root, 'output', 'clear', 'scene-beach-day.jpg'), 'utf8');
    expect(image).toBe('beach-day');
    expect(await scenesFor({ findGame: true, clearScene: 'none' })).toEqual(forest);
    expect(await scenesFor({ findGame: false, clearScene: 'beach-day' })).toEqual(forest);
  });

  it('景色めぐりの景色の画像も入れる（scene-tour.md の R7）', async () => {
    const outputDir = join(root, 'output', 'tour');
    const features = {
      ...scenery.features,
      sceneTour: ['beach-day' as const, 'underwater-reef' as const],
    };
    const config = { ...scenery, features };
    await publishAr360({ config, outputDir, ...sources, assetPath: noAssets });
    const names = (await readdir(outputDir)).filter((name) => name.startsWith('scene-')).sort();
    expect(names).toEqual([
      'scene-beach-day-preview.jpg',
      'scene-beach-day.jpg',
      'scene-magic-forest-preview.jpg',
      'scene-magic-forest.jpg',
      'scene-underwater-reef-preview.jpg',
      'scene-underwater-reef.jpg',
    ]);
  });

  it('index.html・ランタイム・three.js をフォルダに書き出す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    expect((await readdir(outputDir)).sort()).toEqual([
      'ambient-sound.js',
      'ambient.js',
      'ar360.css',
      'ar360.js',
      'auto-look.js',
      'clear-sound.js',
      'come-back.js',
      'context-lost.js',
      'find-hint.js',
      'firework-shapes.js',
      'found-list.js',
      'frame-pace.js',
      'index.html',
      'link-line.js',
      'look-hint.js',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-info.js',
      'photo-frame.js',
      'photo-paper.js',
      'photo-qr-load.js',
      'photo-qr.js',
      'photo-timer.js',
      'pick-up.js',
      'qrcode.js',
      'scene-magic-forest-preview.jpg',
      'scene-magic-forest.jpg',
      'scenery-tour.js',
      'scratch-surface.js',
      'scratch.js',
      'shapes.js',
      'share-url.js',
      'spark-points.js',
      'tap-burst.js',
      'tap-sound.js',
      'three.core.js',
      'three.module.js',
      'wake-lock.js',
    ]);
    expect(await readFile(join(outputDir, 'ar360.js'), 'utf8')).toBe(RUNTIME);
    // ar360.js が同じフォルダから読む、平たい形（ハート・星）を作る処理（決定 146）
    expect(await readFile(join(outputDir, 'shapes.js'), 'utf8')).toBe('shapes');
    // ar360.js が同じフォルダから読む、画面を点けたままにする処理
    expect(await readFile(join(outputDir, 'wake-lock.js'), 'utf8')).toBe('wake-lock');
    // ar360.js が同じフォルダから読む周囲の演出
    expect(await readFile(join(outputDir, 'ambient.js'), 'utf8')).toBe('ambient');
    // iOS 16.0〜16.3 の Safari が読めない static ブロックを変換して置く（決定 137）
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
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('<title>t</title>');
  });

  // 開発サーバーを動かしたまま新しいコードを取り込むと、サーバーのコードは前のまま、ランタイムだけが新しくなる
  it('このコードが知らないファイルを読み、知っているファイルを読まなくなったランタイムでも書き出せる', async () => {
    const entry = join(sources.runtimeDir, 'ar360.js');
    await writeFile(entry, RUNTIME.replace('wake-lock.js', 'brand-new.js'));
    await writeFile(join(sources.runtimeDir, 'brand-new.js'), 'brand-new');
    const outputDir = join(root, 'out');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: () => '' });
    expect(await readFile(join(outputDir, 'brand-new.js'), 'utf8')).toBe('brand-new');
    expect(await readdir(outputDir)).not.toContain('wake-lock.js');
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    expect(html).toMatch(/"\.\/brand-new\.js":"\.\/brand-new\.js\?v=\w{10}"/);
    expect(html).not.toMatch(/href="\.\/wake-lock\.js/);
  });

  it('設定が指す画像（背景・LP）を、アップロードした場所から設定のファイル名で置く', async () => {
    const outputDir = join(root, 'output', 'p1');
    const assets = join(root, 'assets');
    await mkdir(assets, { recursive: true });
    for (const name of ['image-1.png', 'image-2.jpg', 'image-3.png', 'image-4.png']) {
      await writeFile(join(assets, name), name);
    }
    const config: Ar360Config = {
      ...scenery,
      background: { type: 'image', file: 'image-1.png' },
      lp: {
        ...scenery.lp,
        background: { type: 'image', file: 'image-2.jpg', dim: 0.2 },
        blocks: [
          { type: 'logo', file: 'image-3.png', alt: '' },
          { type: 'button', text: '始める' },
        ],
      },
    };
    await publishAr360({ config, outputDir, ...sources, assetPath: (f) => join(assets, f) });
    const files = await readdir(outputDir);
    // 粗い画像の無い画像が背景（scene-fast-preview.md の R10）
    expect(files.filter((f) => /^scene-|-preview/.test(f))).toEqual([]);
    expect(files.filter((f) => f.startsWith('image-')).sort()).toEqual([
      'image-1.png',
      'image-2.jpg',
      'image-3.png',
    ]);
    expect(await readFile(join(outputDir, 'image-3.png'), 'utf8')).toBe('image-3.png');
  });

  it('背景にした画像の粗い画像だけを一緒に置き、ページから先に読ませる（scene-fast-preview.md の R9）', async () => {
    const outputDir = join(root, 'output', 'p1');
    const assets = join(root, 'assets');
    await mkdir(assets, { recursive: true });
    for (const name of ['image-1.png', 'image-1-preview.jpg', 'image-2-preview.jpg']) {
      await writeFile(join(assets, name), name);
    }
    const size = { width: 4096, height: 2048, bytes: 400_000 };
    const uploads = [
      { file: 'image-1.png', ...size, preview: true as const },
      { file: 'image-2.png', ...size, preview: true as const },
    ];
    const input = { outputDir, ...sources, uploads, assetPath: (f: string) => join(assets, f) };
    const background = { type: 'image' as const, file: 'image-1.png' };
    const lp = { ...scenery.lp, background: { type: 'blurredPanorama' as const } };
    await publishAr360({ ...input, config: { ...scenery, background, lp } });
    const images = async () => (await readdir(outputDir)).filter((f) => f.startsWith('image-'));
    expect((await images()).sort()).toEqual(['image-1-preview.jpg', 'image-1.png']);
    expect(await readFile(join(outputDir, 'image-1-preview.jpg'), 'utf8')).toBe(
      'image-1-preview.jpg',
    );
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    expect(html).toContain('"panoramaPreview":"image-1-preview.jpg"');
    expect(html).toMatch(/id="lpPano"[^>]*\.\/image-1-preview\.jpg/);

    await publishAr360({ ...input, config: scenery });
    expect(await images()).toEqual([]);
  });

  it('書き出し直すと前の内容（使わなくなった画像）を残さない', async () => {
    const outputDir = join(root, 'output', 'p1');
    const panoPath = join(root, 'upload.jpg');
    await writeFile(panoPath, 'jpg');
    const image: Ar360Config = {
      ...scenery,
      background: { type: 'image', file: 'image-1.jpg' },
    };
    await publishAr360({ config: image, outputDir, ...sources, assetPath: () => panoPath });
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: () => panoPath });
    expect(await readdir(outputDir)).not.toContain('image-1.jpg');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('選んだ景色の画像だけを入れ、景色を変えて書き出すと入れ替える（scene-background.md の R6）', async () => {
    const outputDir = join(root, 'output', 'p1');
    const scenes = async () => (await readdir(outputDir)).filter((f) => f.startsWith('scene-'));
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    expect(await scenes()).toEqual(['scene-magic-forest-preview.jpg', 'scene-magic-forest.jpg']);
    const config: Ar360Config = { ...scenery, background: { type: 'scene', scene: 'beach-day' } };
    await publishAr360({ config, outputDir, ...sources, assetPath: noAssets });
    expect(await scenes()).toEqual(['scene-beach-day-preview.jpg', 'scene-beach-day.jpg']);
    expect(await readFile(join(outputDir, 'scene-beach-day.jpg'), 'utf8')).toBe('beach-day');
    expect(await readFile(join(outputDir, 'scene-beach-day-preview.jpg'), 'utf8')).toBe(
      'rough beach',
    );
  });

  it('景色の画像を写せなければ例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    const config: Ar360Config = { ...scenery, background: { type: 'scene', scene: 'candy-land' } };
    await expect(
      publishAr360({ config, outputDir, ...sources, assetPath: noAssets }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(sources.scenesDir, 'candy-land.jpg') });
    expect(await readdir(outputDir)).toContain('scene-magic-forest.jpg');
  });

  it('粗い景色を写せなければ例外にし、前のページを残す（scene-fast-preview.md の R6）', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    await writeFile(join(sources.scenesDir, 'candy-land.jpg'), 'candy');
    const config: Ar360Config = { ...scenery, background: { type: 'scene', scene: 'candy-land' } };
    await expect(
      publishAr360({ config, outputDir, ...sources, assetPath: noAssets }),
    ).rejects.toMatchObject({
      code: 'ENOENT',
      path: join(sources.scenesDir, 'candy-land-preview.jpg'),
    });
    expect((await readdir(outputDir)).filter((f) => f.startsWith('scene-'))).toEqual([
      'scene-magic-forest-preview.jpg',
      'scene-magic-forest.jpg',
    ]);
  });

  it('設定が指す画像が無ければ例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    const config: Ar360Config = {
      ...scenery,
      background: { type: 'image', file: 'image-9.jpg' },
    };
    await expect(
      publishAr360({ config, outputDir, ...sources, assetPath: (f) => join(root, f) }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(root, 'image-9.jpg') });
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('<title>t</title>');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('材料が無いときは例外にし、前のページを残す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    await rm(join(sources.threeDir, 'three.core.js'));
    await expect(
      publishAr360({
        config: { ...scenery, title: 'new' },
        outputDir,
        ...sources,
        assetPath: noAssets,
      }),
    ).rejects.toMatchObject({ code: 'ENOENT', path: join(sources.threeDir, 'three.core.js') });
    expect(await readFile(join(outputDir, 'index.html'), 'utf8')).toContain('<title>t</title>');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });

  it('前回の書き出しが途中で残した作業フォルダがあっても、それを捨てて書き出す', async () => {
    const outputDir = join(root, 'output', 'p1');
    await mkdir(join(`${outputDir}.tmp`, 'old'), { recursive: true });
    await writeFile(join(`${outputDir}.tmp`, 'old', 'stale.txt'), 'x');
    await publishAr360({ config: scenery, outputDir, ...sources, assetPath: noAssets });
    expect(await readdir(outputDir)).not.toContain('old');
    expect(await readdir(join(root, 'output'))).toEqual(['p1']);
  });
});

describe('replaceFolder', () => {
  it('前のフォルダは名前を変えて退け、作ったフォルダを置いてから消す（途中まで消したフォルダを見せない）', async () => {
    const out = join(root, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'old');
    fsLog.length = 0;
    await replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new'));
    expect(await readFile(join(out, 'index.html'), 'utf8')).toBe('new');
    expect(fsLog).toEqual([
      ['rm', `${out}.tmp`],
      ['rm', `${out}.old`],
      ['rename', out, `${out}.old`],
      ['rename', `${out}.tmp`, out],
      ['rm', `${out}.old`],
    ]);
    expect((await readdir(root)).sort()).toEqual(['out', 'runtime', 'scenes', 'three']);
  });

  it('前回の退避が残っていても捨て、初めての書き出し（前のフォルダが無い）でも置ける', async () => {
    const out = join(root, 'out');
    await mkdir(`${out}.old`);
    await writeFile(join(`${out}.old`, 'stale.js'), 'x');
    await replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new'));
    expect(await readdir(out)).toEqual(['index.html']);
    expect((await readdir(root)).sort()).toEqual(['out', 'runtime', 'scenes', 'three']);
  });

  it('前のフォルダを退けられない（ENOENT 以外）ときは例外にし、前のページを残す', async () => {
    const out = join(root, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'old');
    const denied = Object.assign(new Error('EACCES: denied'), { code: 'EACCES' });
    vi.mocked(fs.rename).mockRejectedValueOnce(denied);
    await expect(
      replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new')),
    ).rejects.toBe(denied);
    expect(await readFile(join(out, 'index.html'), 'utf8')).toBe('old');
  });

  it('入れ替えた後に退けた方を消せなくても、書き出しは成功にしてログに残す', async () => {
    const out = join(root, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'old');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const busy = Object.assign(new Error('EBUSY: busy'), { code: 'EBUSY' });
    const real = vi.mocked(fs.rm).getMockImplementation() as typeof fs.rm;
    vi.mocked(fs.rm).mockImplementation(async (path, options) => {
      if (path === `${out}.old` && (await readdir(root)).includes('out.old')) throw busy;
      return real(path, options);
    });
    await expect(
      replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new')),
    ).resolves.toBeUndefined();
    expect(await readFile(join(out, 'index.html'), 'utf8')).toBe('new');
    expect(log).toHaveBeenCalledWith(busy);
    vi.mocked(fs.rm).mockImplementation(real);
  });

  it('作ったフォルダを置けなければ、退けた前のページを戻してから例外にする', async () => {
    const out = join(root, 'out');
    await mkdir(out);
    await writeFile(join(out, 'index.html'), 'old');
    const denied = Object.assign(new Error('EXDEV: cross'), { code: 'EXDEV' });
    const real = vi.mocked(fs.rename).getMockImplementation() as typeof fs.rename;
    vi.mocked(fs.rename).mockImplementation(async (from, to) => {
      if (from === `${out}.tmp`) throw denied;
      return real(from, to);
    });
    await expect(
      replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new')),
    ).rejects.toBe(denied);
    expect(await readFile(join(out, 'index.html'), 'utf8')).toBe('old');
    vi.mocked(fs.rename).mockImplementation(real);
  });

  it('初めての書き出しで作ったフォルダを置けなければ、そのまま例外にする', async () => {
    const out = join(root, 'out');
    const denied = Object.assign(new Error('EXDEV: cross'), { code: 'EXDEV' });
    const real = vi.mocked(fs.rename).getMockImplementation() as typeof fs.rename;
    vi.mocked(fs.rename).mockImplementation(async (from, to) => {
      if (from === `${out}.tmp`) throw denied;
      return real(from, to);
    });
    await expect(
      replaceFolder(out, (staging) => writeFile(join(staging, 'index.html'), 'new')),
    ).rejects.toBe(denied);
    expect((await readdir(root)).sort()).toEqual(['out.tmp', 'runtime', 'scenes', 'three']);
    vi.mocked(fs.rename).mockImplementation(real);
  });
});
