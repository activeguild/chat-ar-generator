// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { publishAr360 } from '../ar360/publish';
import { publishImageTracking } from '../imageTracking/publish';
import { addFileVersions } from './fileVersions';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'file-versions-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const HEAD =
  '<link rel="stylesheet" href="./a.css">\n<link rel="modulepreload" href="./b.js">\n</head>';
const page = () => readFile(join(root, 'index.html'), 'utf8');
const importMap = (html: string): Record<string, string> =>
  JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(html)?.[1] ?? '{}').imports;

describe('addFileVersions（docs/specs/ar-page-file-versions.md）', () => {
  beforeEach(async () => {
    await writeFile(join(root, 'index.html'), `<head>${HEAD}<p>./a.css</p>`);
    await writeFile(join(root, 'a.css'), 'a {}');
    await writeFile(join(root, 'b.js'), 'export {};');
    await writeFile(join(root, 'late.js'), '1;');
    await writeFile(join(root, 'xr.js'), '2;');
    await writeFile(join(root, 'image-1.png'), '');
  });

  it('CSS と先読みの URL に版を付け、対応表を先読みより前に置く（R1・R2）', async () => {
    await addFileVersions(root, ['xr.js']);
    const html = await page();
    expect(html).toMatch(
      /^<head><script type="importmap">.*<\/script>\n<link rel="stylesheet" href="\.\/a\.css\?v=[0-9a-f]{10}">\n<link rel="modulepreload" href="\.\/b\.js\?v=[0-9a-f]{10}">\n<\/head><p>\.\/a\.css<\/p>$/,
    );
    const map = importMap(html);
    expect(Object.keys(map)).toEqual(['./b.js', './late.js']);
    expect(html).toContain(`href="${map['./b.js']}"`);
    // printf '1;' | sha256sum の先頭 10 文字（決定 2）
    expect(map['./late.js']).toBe('./late.js?v=0889a34434');
  });

  it('版は中身だけで決まり、変えたファイルの版だけが変わる（R3）', async () => {
    const versions = async () => {
      await writeFile(join(root, 'index.html'), `<head>${HEAD}`);
      await addFileVersions(root, []);
      return Array.from((await page()).matchAll(/\.\/([\w-]+\.\w+)\?v=(\w+)">/g), (m) => m[2]);
    };
    const before = await versions();
    expect(await versions()).toEqual(before);
    await writeFile(join(root, 'a.css'), 'a { color: red }');
    const after = await versions();
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    const late = async () => importMap(await page())['./late.js'];
    const old = await late();
    await writeFile(join(root, 'late.js'), '3;');
    expect(await versions()).toEqual(after);
    expect(await late()).not.toBe(old);
  });

  it('フォルダに無い CSS を指していたら失敗にする', async () => {
    await rm(join(root, 'a.css'));
    await expect(addFileVersions(root, [])).rejects.toThrow(
      'a.css が書き出したフォルダにありません',
    );
  });

  // 開発サーバーを動かしたまま、import の減ったランタイムを取り込むと、先読みの一覧だけが前のまま残る
  it('フォルダに無い JavaScript の先読みは外し、残りはそのまま書き出す', async () => {
    await rm(join(root, 'b.js'));
    await addFileVersions(root, []);
    const html = await page();
    expect(html).not.toContain('modulepreload');
    expect(html).toMatch(
      /<link rel="stylesheet" href="\.\/a\.css\?v=[0-9a-f]{10}">\n<\/head><p>\.\/a\.css<\/p>$/,
    );
    expect(Object.keys(importMap(html))).toEqual(['./late.js', './xr.js']);
  });
});

describe('書き出したページの版', () => {
  const runtimeDir = join(process.cwd(), 'runtime');
  const threeDir = join(process.cwd(), 'node_modules', 'three', 'build');
  let asset: string;
  beforeEach(async () => {
    asset = join(root, 'asset');
    await writeFile(asset, '');
  });

  const check = async (
    outputDir: string,
    engine: string[],
    publish: (title: string) => Promise<void>,
  ) => {
    await publish('はじめの題');
    const before = importMap(await readFile(join(outputDir, 'index.html'), 'utf8'));
    await publish('直した題');
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    const map = importMap(html);
    // 縮小・変換した three.js と qrcode.js も、書き出すたびに同じ中身になる（R3）
    expect(map).toEqual(before);
    const scripts = (await readdir(outputDir)).filter(
      (file) => file.endsWith('.js') && !engine.includes(file),
    );
    expect(Object.keys(map).sort()).toEqual(scripts.map((file) => `./${file}`).sort());
    const links = Array.from(
      html.matchAll(/<link rel="(?:stylesheet|modulepreload)" href="([^"]*)">/g),
      (m) => m[1] as string,
    );
    expect(links.length).toBeGreaterThan(5);
    expect(html.indexOf('importmap')).toBeGreaterThan(0);
    expect(html.indexOf('importmap')).toBeLessThan(html.indexOf('<link rel='));
    for (const link of links) expect(link).toMatch(/\?v=[0-9a-f]{10}$/);
    for (const link of links.filter((l) => l.includes('.js'))) {
      expect(Object.values(map)).toContain(link);
    }
  };

  it('360 度', async () => {
    const outputDir = join(root, 'out');
    await check(outputDir, [], (title) =>
      publishAr360({
        config: { ...editConfig, title },
        outputDir,
        runtimeDir,
        threeDir,
        scenesDir: 'assets/scenes',
        assetPath: () => asset,
      }),
    );
  });

  it('画像トラッキング（エンジンには付けない）', async () => {
    const outputDir = join(root, 'out');
    await check(outputDir, ['xr.js', 'xr-tracking.js'], (title) =>
      publishImageTracking({
        config: { ...itConfig, title },
        target: { width: 1200, height: 1600 },
        outputDir,
        runtimeDir,
        threeDir,
        engineDir: join(process.cwd(), 'vendor', '8thwall'),
        assetPath: () => asset,
      }),
    );
    // 対応表の効かない target.json は、毎回確かめて読む（R4）
    const runtime = await readFile(join(outputDir, 'image-tracking.js'), 'utf8');
    expect(runtime).toContain("fetch('./target.json', { cache: 'no-cache' })");
  });
});
