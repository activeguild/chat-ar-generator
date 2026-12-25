import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawPhotoPaper } from '../../../runtime/photo-paper.js';
import { drawPhotoQr, photoQrSize } from '../../../runtime/photo-qr.js';
import { loadPhotoQr } from '../../../runtime/photo-qr-load.js';
import { stubCanvas } from '../../../test/canvas';
import { PHOTO_FRAMES } from './config';

const PAGE = 'https://example.com/ar/p1/?shop=2#a';
const create = (text: string) => QRCode.create(text, { errorCorrectionLevel: 'L' }).modules;

const pixels = (font: string) => Number(/([\d.]+)px/.exec(font)?.[1]);

afterEach(() => vi.restoreAllMocks());

describe('loadPhotoQr（いま開いているページの QR コード。photo-qr.md の R1・R5）', () => {
  it('? と # の後ろも含む URL の QR コードを作る', async () => {
    const load = vi.fn(async () => ({ default: QRCode }));
    const qr = await loadPhotoQr({ url: new URL(PAGE), load });
    expect(qr?.size).toBe(create(PAGE).size);
    expect(Array.from(qr?.data ?? [])).toEqual(Array.from(create(PAGE).data));
  });

  it('SNS・広告のアプリが足した見分ける項目を除き、ほかの項目は残す', async () => {
    const load = async () => ({ default: QRCode });
    const added = `fbclid=${'a'.repeat(300)}&utm_source=ig&utm_medium=social&GCLID=1`;
    const url = new URL(`https://example.com/ar/p1/?shop=2&${added}&igshidden=3#a`);
    const qr = await loadPhotoQr({ url, load });
    const kept = create('https://example.com/ar/p1/?shop=2&igshidden=3#a');
    expect(Array.from(qr?.data ?? [])).toEqual(Array.from(kept.data));
    expect(url.search).toContain('fbclid');
  });

  it.each(
    'utm_source gad_source gad_campaignid fbclid mibextid igsh igshid gclid gbraid wbraid dclid srsltid yclid ldtag_cl ttclid twclid msclkid li_fat_id ScCid mc_eid mc_cid _hsenc _hsmi _ga _gl'.split(
      ' ',
    ),
  )('見分ける項目 %s を除く（決定 9）', async (name) => {
    const spy = vi.spyOn(QRCode, 'create');
    const load = async () => ({ default: QRCode });
    await loadPhotoQr({ url: new URL(`https://example.com/ar/?${name}=1&shop=2`), load });
    await loadPhotoQr({ url: new URL(`https://example.com/ar/?${name}=1`), load });
    expect(spy.mock.calls.map(([text]) => text)).toEqual([
      'https://example.com/ar/?shop=2',
      'https://example.com/ar/',
    ]);
  });

  it('名前が %5F のように書かれた見分ける項目も除く', async () => {
    const spy = vi.spyOn(QRCode, 'create');
    const load = async () => ({ default: QRCode });
    const url = 'https://example.com/ar/?mc%5Feid=abc&utm%5Fsource&%8E=1&shop=2';
    await loadPhotoQr({ url: new URL(url), load });
    expect(spy.mock.calls.map(([text]) => text)).toEqual(['https://example.com/ar/?%8E=1&shop=2']);
  });

  it('項目を除いても、残す項目と # の後ろは元の書き方のまま', async () => {
    const spy = vi.spyOn(QRCode, 'create');
    const load = async () => ({ default: QRCode });
    const url = 'https://example.com/ar/?preview&fbclid=1&a=b%20c&p=x/y:z,%8E&a=2#utm_source=ig';
    await loadPhotoQr({ url: new URL(url), load });
    expect(spy.mock.calls.map(([text]) => text)).toEqual([url.replace('&fbclid=1', '')]);
  });

  it('見分ける項目を除いた長さが 230 文字までなら作り、231 文字からは作らない', async () => {
    const load = async () => ({ default: QRCode });
    const sized = (length: number) =>
      new URL(`${'https://example.com/?a='.padEnd(length, 'b')}&fbclid=1`);
    expect(await loadPhotoQr({ url: sized(230), load })).not.toBeNull();
    expect(await loadPhotoQr({ url: sized(231), load })).toBeNull();
  });

  it('マスを作る途中で失敗しても、理由をコンソールに残して null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = new Error('too long');
    vi.spyOn(QRCode, 'create').mockImplementation(() => {
      throw err;
    });
    const load = async () => ({ default: QRCode });
    expect(await loadPhotoQr({ url: new URL(PAGE), load })).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(err);
  });

  it.each([
    'http://example.com/ar/',
    'https://localhost:3001/ar/p1/',
    'https://example.com/'.padEnd(231, 'a'),
  ])('スマホで開けない・長すぎる URL（%s）なら、作るファイルを読まずに null', async (url) => {
    const load = vi.fn();
    expect(await loadPhotoQr({ url: new URL(url), load })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('何も渡さなければ、いま開いているページの URL を使う（テストの localhost では null）', async () => {
    expect(await loadPhotoQr()).toBeNull();
  });

  it('作るファイルを読めなければ、理由をコンソールに残して null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = new Error('offline');
    const load = () => Promise.reject(err);
    expect(await loadPhotoQr({ url: new URL(PAGE), load })).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(err);
  });
});

describe('photoQrSize（QR コードの大きさ。R2・R5）', () => {
  it.each([
    [1170, 2532],
    [2532, 1170],
  ])('写真（%i×%i）の短い辺の 22%% までで、1 マスは整数の px', (width, height) => {
    // 33 マス + 余白 8 = 41 マス。1170 × 0.22 = 257.4 に、1 マス 6px の 246 が収まる
    expect(photoQrSize(width, height, { size: 33 })).toEqual({
      cell: 6,
      all: 246,
      gap: 47,
      height: 246 + 47 * 2,
    });
  });

  it('1 マスが 3px を割る小さな写真では、3px まで大きくする', () => {
    expect(photoQrSize(390, 844, { size: 33 })).toMatchObject({ cell: 3, all: 123 });
  });

  it('写真の幅の 6 割ちょうどまでは入れ、超えたら入れない', () => {
    expect(photoQrSize(205, 400, { size: 33 })?.all).toBe(123);
    expect(photoQrSize(204, 400, { size: 33 })).toBeNull();
    expect(photoQrSize(0, 0, { size: 33 })).toBeNull();
  });
});

describe('drawPhotoQr（QR コードを描く。R2）', () => {
  it('白い地に、4 マスの余白を空けて、黒いマスを並びのとおりに描く', () => {
    const { g, rects } = stubCanvas();
    drawPhotoQr(g, { size: 2, data: [1, 0, 0, 1] }, 3, 100, 200);
    expect(rects()).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [100, 200, 30, 30] },
      { kind: 'rect', fill: '#000000', box: [112, 212, 3, 3] },
      { kind: 'rect', fill: '#000000', box: [115, 215, 3, 3] },
    ]);
  });
});

describe('drawPhotoPaper（写真の紙に QR コードを入れる。R1〜R4）', () => {
  const lp = { buttonColor: '#d23b5b', buttonTextColor: '#fff0f0' };
  const takenAt = new Date(2026, 11, 25);
  const qr = create(PAGE);
  const [W, H] = [1170, 2532];

  function draw(ui: object, code: typeof qr | null = qr, size = [W, H]) {
    const stub = stubCanvas();
    // 文字の大きさは小数になるので、幅は小数まで読んで測る
    stub.g.measureText = (text) => ({ width: [...text].length * pixels(stub.g.font) });
    // 枠の飾りを描く呼び出しは、記録しない
    const g = new Proxy(stub.g as Record<string, unknown>, {
      get: (target, key: string) => (key in target ? target[key] : () => {}),
    });
    stub.getContext.mockReturnValue(g as unknown as null);
    const canvas = document.createElement('canvas');
    const [width, height] = size as [number, number];
    const place = drawPhotoPaper(canvas, width, height, {
      ui,
      lp,
      takenAt,
      family: 'serif',
      qr: code,
    });
    // QR コードの地は、紙の全体に塗る枠の地と違い、紙より小さい白い四角
    const white = stub.rects().find((r) => r.fill === '#ffffff' && r.box[2] !== canvas.width);
    const [x = 0, y = 0, all = 0] = white?.box ?? [];
    const texts = stub.texts().map((t) => {
      const wide = [...t.text].length * pixels(t.font);
      return { ...t, left: t.x - wide / 2, right: t.x + wide / 2 };
    });
    return { canvas, place, white, qrBox: { x, y, right: x + all, bottom: y + all }, texts };
  }

  it('文字も日付も無ければ、帯の右に QR コード、左に案内の文を入れる', () => {
    const { canvas, qrBox, texts } = draw({});
    const size = photoQrSize(W, H, qr);
    expect([canvas.width, canvas.height]).toEqual([W, H + (size?.height ?? 0)]);
    expect(canvas.width - qrBox.right).toBe(size?.gap);
    expect(qrBox.y).toBe(H + (size?.gap ?? 0));
    expect(texts.map((t) => t.text)).toEqual(['QR コードから体験できます']);
  });

  it('文字があれば案内の文は入れず、日付だけなら案内の文の下に日付を並べる', () => {
    const text = (ui: object) => draw(ui).texts.map((t) => t.text);
    expect(text({ photoCaption: '#春フェス2026' })).toEqual(['#春フェス2026']);
    expect(text({ photoCaption: '#春フェス2026', photoDate: true })).toEqual([
      '#春フェス2026',
      '2026.12.25',
    ]);
    expect(text({ photoCaption: ' 　', photoDate: true })).toEqual([
      'QR コードから体験できます',
      '2026.12.25',
    ]);
  });

  it.each(
    PHOTO_FRAMES.flatMap((frame) => [
      { frame, size: [W, H] },
      { frame, size: [H, W] },
    ]),
  )(
    '枠 $frame 、写真 $size でも、全角 30 文字と日付が QR コード・写真・紙の端に重ならない',
    ({ frame, size }) => {
      const ui = { photoFrame: frame, photoCaption: 'あ'.repeat(30), photoDate: true };
      const { canvas, place, qrBox, texts } = draw(ui, qr, size);
      const [width, height] = size as [number, number];
      const edge = Math.min(width, height) * (frame === 'none' ? 0.039 : 0.057);
      expect(texts).toHaveLength(2);
      for (const { left, right, y } of texts) {
        expect(left).toBeGreaterThanOrEqual(edge - 1);
        expect(right).toBeLessThan(qrBox.x);
        expect(y).toBeGreaterThan(place.y + height);
      }
      expect(qrBox.y).toBeGreaterThan(place.y + height);
      // 枠の線と絵柄は、紙の端から短い辺の 5.7% までに描く（photo-frame.js）
      expect(canvas.height - qrBox.bottom).toBeGreaterThanOrEqual(edge);
      expect(canvas.width - qrBox.right).toBeGreaterThanOrEqual(edge);
      if (frame !== 'none') expect(qrBox.right).toBe(place.x + width);
    },
  );

  it('QR コードが無い・入らない大きさなら、設定が無いときと同じ紙にする（R5・R6）', () => {
    const size = [180, 400];
    const ui = { photoCaption: 'あ' };
    const plain = draw(ui, null, size);
    const tooSmall = draw(ui, qr, size);
    expect(tooSmall.white).toBeUndefined();
    expect(tooSmall.canvas.height).toBe(plain.canvas.height);
    expect(tooSmall.texts).toEqual(plain.texts);
    expect(plain.texts[0]?.x).toBe(90);
    expect(draw({ photoQr: true }, null).texts).toEqual([]);
  });
});
