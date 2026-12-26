// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { GET } from '../../app/editor/[file]/route';
import { publishAr360 } from '../ar360/publish';
import { publishImageTracking } from '../imageTracking/publish';

// 書き出しは import をたどって写し、編集画面は手で書いた一覧から返す。たどり方の漏れや一覧への書き忘れがあると、
// ページが起動しないままほかのテストは通るので、実物のランタイムの import と比べる
const runtimeDir = join(process.cwd(), 'runtime');
const threeDir = join(process.cwd(), 'node_modules', 'three', 'build');

const importsOf = async (file: string, pattern: RegExp) =>
  Array.from((await readFile(join(runtimeDir, file), 'utf8')).matchAll(pattern), (m) => m[1]);
const STATIC = /from '\.\/([\w-]+\.js)'/g;
const ANY = /(?:from |import\()'\.\/([\w-]+\.js)'/g;

/** 書き出したフォルダの JavaScript が import するのに、フォルダに無いもの（three.js は縮小で from と名前の間が詰まる） */
const missingImports = async () => {
  const files = await readdir(outputDir);
  const missing: string[] = [];
  for (const file of files.filter((f) => f.endsWith('.js') && !f.startsWith('xr'))) {
    const code = await readFile(join(outputDir, file), 'utf8');
    for (const [, name] of code.matchAll(/from\s*['"]\.\/([\w-]+\.js)['"]/g)) {
      if (!files.includes(name as string)) missing.push(`${file} -> ${name}`);
    }
  }
  return missing;
};

let outputDir: string;
let asset: string;
beforeEach(async () => {
  outputDir = join(await mkdtemp(join(tmpdir(), 'runtime-imports-')), 'out');
  asset = join(outputDir, '..', 'asset');
  await writeFile(asset, '');
});
afterEach(() => rm(join(outputDir, '..'), { recursive: true, force: true }));

describe('ランタイムが読むファイル', () => {
  it('360 度の生成ページのフォルダに、ar360.js が読むファイルがすべて入る', async () => {
    await publishAr360({
      config: editConfig,
      outputDir,
      runtimeDir,
      threeDir,
      scenesDir: 'assets/scenes',
      assetPath: () => asset,
    });
    const imports = await importsOf('ar360.js', STATIC);
    expect(imports).toEqual(
      expect.arrayContaining([
        'come-back.js',
        'context-lost.js',
        'find-hint.js',
        'firework-shapes.js',
        'found-list.js',
        'wake-lock.js',
        'lp-compare.js',
        'lp-countdown.js',
        'lp-scenery.js',
        'lp-scroll-in.js',
        'lp-share.js',
        'share-url.js',
        'lp-start-button.js',
        'open-on-phone.js',
        'frame-pace.js',
        'link-line.js',
        'look-hint.js',
        'part-info.js',
        'pick-up.js',
        'scenery-tour.js',
        'scratch.js',
        'spark-points.js',
        'auto-look.js',
      ]),
    );
    // PC で開いたときだけ読む（docs/specs/lp-open-on-phone.md）
    const lazy = await importsOf('open-on-phone.js', /QR_SCRIPT = '\.\/([\w-]+\.js)'/g);
    expect(lazy).toEqual(['qrcode.js']);
    // 写真に QR コードを入れるときだけ読む（docs/specs/photo-qr.md）
    expect(await importsOf('photo-qr-load.js', /QR_SCRIPT = '\.\/([\w-]+\.js)'/g)).toEqual(lazy);
    expect(await readdir(outputDir)).toEqual(expect.arrayContaining([...imports, ...lazy]));
    expect(await missingImports()).toEqual([]);
    // 順に読むファイルは、先に読ませておく
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    for (const file of imports) expect(html).toContain(String(file));
  });

  it('画像トラッキングの生成ページのフォルダに、image-tracking.js が読むファイルがすべて入る', async () => {
    await publishImageTracking({
      config: itConfig,
      target: { width: 1200, height: 1600 },
      outputDir,
      runtimeDir,
      threeDir,
      engineDir: join(process.cwd(), 'vendor', '8thwall'),
      assetPath: () => asset,
    });
    const imports = await importsOf('image-tracking.js', STATIC);
    expect(imports).toEqual(
      expect.arrayContaining([
        'come-back.js',
        'context-lost.js',
        'firework-shapes.js',
        'start-trouble.js',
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
        'spark-points.js',
        'press-sound.js',
        'scene-sound.js',
        'found-light.js',
        'hand-fingers.js',
      ]),
    );
    // PC で開いたときだけ読む（docs/specs/lp-open-on-phone.md）
    const lazy = await importsOf('open-on-phone.js', /QR_SCRIPT = '\.\/([\w-]+\.js)'/g);
    expect(lazy).toEqual(['qrcode.js']);
    expect(await readdir(outputDir)).toEqual(expect.arrayContaining([...imports, ...lazy]));
    expect(await missingImports()).toEqual([]);
    // 順に読むファイルは、先に読ませておく
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    for (const file of imports) expect(html).toContain(String(file));
  });

  it('編集画面（/editor/）は、どのランタイムが読むファイルも返す', async () => {
    const files = (await readdir(runtimeDir)).filter((f) => f.endsWith('.js'));
    const imports = new Set((await Promise.all(files.map((f) => importsOf(f, ANY)))).flat());
    expect(imports).toContain('lp-editor.js');
    for (const file of imports) {
      const response = await GET(new Request(`http://localhost:3000/editor/${file}`), {
        params: Promise.resolve({ file: String(file) }),
      });
      expect([file, response.status]).toEqual([file, 200]);
    }
  });
});
