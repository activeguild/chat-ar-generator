// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import QRCode from 'qrcode';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SCRIPT_TARGET } from './oldSafari';
import { writeQrScript } from './qrScript';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'qr-script-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('writeQrScript', () => {
  it('ほかのファイルを読まない 1 つのファイルで、元の qrcode と同じ QR コードを作れる', async () => {
    await writeQrScript(root);
    // 何も無いフォルダに置いて読めるので、ほかのファイルは読んでいない
    const { default: bundled } = await import(
      /* @vite-ignore */ pathToFileURL(join(root, 'qrcode.js')).href
    );
    const url = 'https://example.com/ar/p1/?shop=2#a';
    const { size, data } = bundled.create(url, { errorCorrectionLevel: 'L' }).modules;
    const expected = QRCode.create(url, { errorCorrectionLevel: 'L' }).modules;
    expect(size).toBe(expected.size);
    expect(Array.from(data)).toEqual(Array.from(expected.data));
  });

  it('PC の読み込みを遅くしない大きさ（30KB 以下）で、ライセンスの表示を含む', async () => {
    await writeQrScript(root);
    const code = await readFile(join(root, 'qrcode.js'), 'utf8');
    expect(Buffer.byteLength(code)).toBeLessThanOrEqual(30_000);
    expect(code).toContain('Copyright (c) 2012 Ryan Day');
    expect(code).toContain('The above copyright notice and this permission notice');
    // qrcode が使っていて一緒に入る dijkstrajs の分
    expect(code).toMatch(/Copyright \(C\) 2008\s+Wyatt Baldwin/);
  });

  it('iOS 16.0 の Safari が読める書き方にする', async () => {
    await writeQrScript(root);
    const code = await readFile(join(root, 'qrcode.js'), 'utf8');
    const as = async (target: string | string[]) =>
      (await transform(code, { target, format: 'esm', loader: 'js' })).code;
    expect((await as([...SCRIPT_TARGET])) === (await as('esnext'))).toBe(true);
  });

  it('置く場所が無ければ、そのまま失敗する', async () => {
    await expect(writeQrScript(join(root, 'none'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
