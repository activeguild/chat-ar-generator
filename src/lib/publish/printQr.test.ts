// @vitest-environment node
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { createPrintQr, parsePublicUrl } from './printQr';

const NOT_HTTPS = 'https:// で始まる URL を入れてください';

describe('parsePublicUrl', () => {
  it('https の URL を、前後の空白を除いて受け取る', () => {
    expect(parsePublicUrl('  https://example.com/ar/ ')).toEqual({
      ok: true,
      url: 'https://example.com/ar/',
      localOnly: false,
    });
  });

  it('日本語は、読み取ったスマホがそのまま開ける形に直す', () => {
    expect(parsePublicUrl('https://例え.jp/春?a=1#b')).toMatchObject({
      url: 'https://xn--r8jz45g.jp/%E6%98%A5?a=1#b',
    });
  });

  it('スラッシュの足りない打ち間違いは、ブラウザと同じ形に直して受け取る', () => {
    expect(parsePublicUrl('https:/example.com/ar')).toMatchObject({
      url: 'https://example.com/ar',
    });
  });

  it.each(['', '   ', 'example.com/ar', 'https://', 'ftp://example.com/', 'javascript:alert(1)'])(
    'https の URL でない「%s」は断る',
    (input) => {
      expect(parsePublicUrl(input)).toEqual({ ok: false, message: NOT_HTTPS });
    },
  );

  it('http はカメラを使えないので断る', () => {
    expect(parsePublicUrl('http://example.com/')).toEqual({
      ok: false,
      message:
        'http:// の URL では、スマホのカメラとセンサーを使えません。https:// で始まる URL を入れてください',
    });
  });

  it.each(['https://user@example.com/', 'https://:dummy@example.com/'])(
    'ユーザー名・パスワードを含む %s は断る',
    (input) => {
      expect(parsePublicUrl(input)).toEqual({
        ok: false,
        message:
          'URL からユーザー名とパスワードを外してください。QR コードを読み取った人に見えてしまいます',
      });
    },
  );

  it('埋め込みでは、見える人と、短縮 URL に頼れないことに合わせた文にする', () => {
    expect(parsePublicUrl(`https://example.com/${'a'.repeat(281)}`, 'embed')).toEqual({
      ok: false,
      message:
        'URL が長すぎます（300 文字まで）。置き場所のフォルダの名前などを短くしてください（短縮 URL では、カメラとセンサーを使えません）',
    });
    expect(parsePublicUrl(`https://example.com/${'a'.repeat(280)}`, 'embed').ok).toBe(true);
    expect(parsePublicUrl('https://user@example.com/', 'embed')).toEqual({
      ok: false,
      message: 'URL からユーザー名とパスワードを外してください。サイトを見た人に見えてしまいます',
    });
  });

  it('カードに使うときは、リンクを受け取る人への文にし、短縮 URL を促さない', () => {
    expect(parsePublicUrl('https://user@example.com/', 'card')).toEqual({
      ok: false,
      message:
        'URL からユーザー名とパスワードを外してください。リンクを受け取った人に見えてしまいます',
    });
    expect(parsePublicUrl(`https://example.com/${'a'.repeat(281)}`, 'card')).toEqual({
      ok: false,
      message:
        'URL が長すぎます（300 文字まで）。置き場所のフォルダの名前などを短くしてください（短縮 URL では、カードの画像が出ません）',
    });
  });

  it('300 文字までは受け取り、301 文字は断る（% の形に直した後の長さ）', () => {
    const base = 'https://example.com/';
    expect(parsePublicUrl(base + 'a'.repeat(300 - base.length)).ok).toBe(true);
    const tooLong = {
      ok: false,
      message: 'URL が長すぎます（300 文字まで）。短い URL を入れてください',
    };
    expect(parsePublicUrl(base + 'a'.repeat(301 - base.length))).toEqual(tooLong);
    // 1 文字が 9 文字（%E6%98%A5）になる
    expect(parsePublicUrl(base + '春'.repeat(32))).toEqual(tooLong);
    expect(parsePublicUrl(base + '春'.repeat(31)).ok).toBe(true);
  });

  it.each([
    'https://localhost:3001/',
    'https://my-pc/',
    'https://my-pc.local/',
    'https://my-pc.local./',
    'https://ar.localhost/',
    'https://10.0.0.1/',
    'https://127.0.0.1/',
    'https://169.254.1.1/',
    'https://172.16.0.1/',
    'https://172.20.0.1/',
    'https://172.31.255.1/',
    'https://192.168.1.5:3001/ar/x/',
    'https://[fe80::1]/',
  ])('%s は同じネットワークの中だけと見る', (input) => {
    expect(parsePublicUrl(input)).toMatchObject({ ok: true, localOnly: true });
  });

  it.each([
    'https://172.15.0.1/',
    'https://172.32.0.1/',
    'https://11.0.0.1/',
    'https://192.169.1.1/',
    'https://10.example.com/',
    'https://local.example.com/',
    'https://notlocal.jp/',
  ])('%s は外から開けると見る', (input) => {
    expect(parsePublicUrl(input)).toMatchObject({ ok: true, localOnly: false });
  });
});

describe('createPrintQr', () => {
  const pngSize = (dataUrl: string) => {
    const png = Buffer.from(dataUrl.replace('data:image/png;base64,', ''), 'base64');
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };

  it.each(['https://example.com/ar/', `https://example.com/${'a'.repeat(280)}`])(
    'PNG は 1 辺 1200 px 以上で、余白 4 マスを含めたマスの数で割り切れる',
    async (url) => {
      const { png } = await createPrintQr(url);
      const modules = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules.size + 8;
      const [width = 0, height] = pngSize(png);
      expect(width).toBe(height);
      expect(width % modules).toBe(0);
      expect(width).toBeGreaterThanOrEqual(1200);
      expect(width).toBeLessThan(1200 + modules);
    },
  );

  it('SVG は塗りの四角だけで描き、マスの並びと余白が QR コードと同じ', async () => {
    const url = 'https://example.com/ar/';
    const { svg } = await createPrintQr(url);
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const size = modules.size + 8;
    expect(svg).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    const markup = decodeURIComponent(svg.slice(svg.indexOf(',') + 1));
    expect(markup).toContain(`width="1200" height="1200" viewBox="0 0 ${size} ${size}"`);
    expect(markup).toContain(`<path fill="#ffffff" d="M0 0h${size}v${size}H0z"/>`);
    // 線で描くと、線の太さを保って拡大するソフトで縞になる
    expect(markup).not.toContain('stroke');

    const dark = markup.slice(markup.indexOf('fill="#000000"'));
    const drawn = new Uint8Array(modules.size * modules.size);
    for (const [, x, y, run, back] of dark.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
      expect(back).toBe(run);
      const start = (Number(y) - 4) * modules.size + Number(x) - 4;
      drawn.fill(1, start, start + Number(run));
    }
    expect([...drawn]).toEqual([...modules.data]);
  });

  it('QR コードに入らない長さは失敗を呼び出し元へ伝える', async () => {
    await expect(createPrintQr('a'.repeat(5000))).rejects.toThrow();
  });
});
