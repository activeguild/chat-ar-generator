import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitImage } from './fitImage';

const MB = 1024 * 1024;
const limits = { bytes: 5 * MB, width: 4096, height: 4096 };

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xda];
/** 向き 6（右に 90 度回して見る）を EXIF に持つ JPEG の先頭 */
const TURNED = [
  ...[0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0],
  ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1],
  ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0],
];

function image(size: number, type = 'image/jpeg', head = type === 'image/png' ? PNG : JPEG): File {
  const file = new File([new Uint8Array(head)], 'photo', { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function sized(size: number, type: string): Blob {
  const blob = new Blob(['y'.repeat(Math.min(size, 9))], { type });
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}

function stubBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => bitmap),
  );
  return bitmap;
}

/** 書き出した回ごとの、大きさ・種類・画質 */
let made: [number, number, string, number | undefined][];
/** 書き出した回ごとのバイト数（足りなければ最後の値） */
let bytes: number[];
/** 不透明でない画素の行（無ければ -1） */
let clearRow: number;
let readRows: number[];
const drawImage = vi.fn();

beforeEach(() => {
  made = [];
  bytes = [MB];
  clearRow = -1;
  readRows = [];
  drawImage.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    drawImage,
    getImageData: (_x: number, y: number, w: number, h: number) => {
      readRows.push(h);
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (clearRow >= y && clearRow < y + h) data[((clearRow - y) * w + w - 1) * 4 + 3] = 254;
      return { data };
    },
  })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
    type?: string,
    quality?: number,
  ) {
    const size = bytes[Math.min(made.length, bytes.length - 1)] as number;
    made.push([this.width, this.height, type as string, quality]);
    done(sized(size, type as string));
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('fitImage（upload-auto-fit.md）', () => {
  it('R2: 上限ちょうどの画像は、選んだファイルのまま返す', async () => {
    const bitmap = stubBitmap(4096, 4096);
    const file = image(5 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(made).toEqual([]);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    [6000, 4000, 4096, 2731],
    [4097, 4096, 4096, 4095],
    [4000, 6000, 2731, 4096],
    [50000, 5, 4096, 1],
  ])('R1: %i×%i の画像を %i×%i の JPEG に縮める', async (w, h, ow, oh) => {
    const bitmap = stubBitmap(w, h);
    const fitted = await fitImage(image(MB), limits);
    expect(made).toEqual([[ow, oh, 'image/jpeg', 0.92]]);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, ow, oh);
    expect(fitted).toBeInstanceOf(File);
    expect([fitted.name, fitted.type]).toEqual(['photo', 'image/jpeg']);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('R1: 横と縦で上限が違うときも、両方に収める', async () => {
    stubBitmap(11008, 5504);
    await fitImage(image(MB), { bytes: 10 * MB, width: 8192, height: 4096 });
    stubBitmap(8000, 8000);
    await fitImage(image(MB), { bytes: 10 * MB, width: 8192, height: 4096 });
    expect(made.map(([w, h]) => [w, h])).toEqual([
      [8192, 4096],
      [4096, 4096],
    ]);
  });

  it('R1: バイト数だけが超えるときは、大きさを保って画質を下げ、足りなければ 0.8 倍ずつ縮める', async () => {
    stubBitmap(1000, 500);
    bytes = [9 * MB, 8 * MB, 5 * MB + 1, 5 * MB];
    await fitImage(image(5 * MB + 1), limits);
    expect(made).toEqual([
      [1000, 500, 'image/jpeg', 0.92],
      [1000, 500, 'image/jpeg', 0.8],
      [1000, 500, 'image/jpeg', 0.65],
      [800, 400, 'image/jpeg', 0.92],
    ]);
  });

  it('R3: 透過のある PNG は PNG のまま、大きさだけを下げる', async () => {
    stubBitmap(5000, 5000);
    // 最後の行の最後の画素だけがわずかに透ける
    clearRow = 4095;
    bytes = [6 * MB, 4 * MB];
    const fitted = await fitImage(image(6 * MB, 'image/png'), limits);
    expect(made).toEqual([
      [4096, 4096, 'image/png', undefined],
      [3277, 3277, 'image/png', undefined],
    ]);
    expect(fitted.type).toBe('image/png');
  });

  it('R3: 透過の無い PNG は JPEG にする。画素は少しずつ読む', async () => {
    stubBitmap(600, 5000);
    await fitImage(image(6 * MB, 'image/png'), limits);
    expect(made).toEqual([[492, 4096, 'image/jpeg', 0.92]]);
    expect(readRows.reduce((a, b) => a + b)).toBe(4096);
    expect(Math.max(...readRows)).toBeLessThanOrEqual(256);
  });

  it('R3: 名前が .jpg でも、中身が透過の PNG なら透過を残す', async () => {
    stubBitmap(5000, 5000);
    clearRow = 0;
    const fitted = await fitImage(image(6 * MB, 'image/jpeg', PNG), limits);
    expect(fitted.type).toBe('image/png');
  });

  it('中身が JPEG・PNG でない画像（WebP など）は縮めず、サーバーに判定させる', async () => {
    const bitmap = stubBitmap(6000, 4000);
    const file = image(MB, '', [0x52, 0x49, 0x46, 0x46]);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(bitmap.close).not.toHaveBeenCalled();
  });

  it.each([
    [8192, 4096, 5242, 2621],
    [5376, 2688, 4300, 2150],
  ])('R1: 横:縦が 2:1 の画像（%i×%i）は、何度縮めてもちょうど 2:1 のまま', async (w, h, ow, oh) => {
    stubBitmap(w, h);
    clearRow = 0;
    const steps = w === 8192 ? 2 : 1;
    bytes = [...Array(steps).fill(11 * MB), MB];
    const background = { bytes: 10 * MB, width: 8192, height: 4096 };
    await fitImage(image(11 * MB, 'image/png'), background);
    expect(made.at(-1)?.slice(0, 2)).toEqual([ow, oh]);
    expect(made).toHaveLength(steps + 1);
  });

  it('決定 4: 見た大きさが収まっていても、記録された大きさが上限を超える JPEG は作り直す（サーバーは記録で比べる）', async () => {
    const background = { bytes: 10 * MB, width: 8192, height: 4096 };
    stubBitmap(6000, 4000);
    const turned = image(MB, 'image/jpeg', TURNED);
    await expect(fitImage(turned, background)).resolves.not.toBe(turned);
    expect(made).toEqual([[6000, 4000, 'image/jpeg', 0.92]]);
    // 記録も収まるなら、回っていてもそのまま
    stubBitmap(4000, 3000);
    await expect(fitImage(turned, background)).resolves.toBe(turned);
    // 回っていない同じ大きさの画像はそのまま
    stubBitmap(6000, 4000);
    const plain = image(MB);
    await expect(fitImage(plain, background)).resolves.toBe(plain);
  });

  it('R6: ブラウザが読めなければ、ログに残して元の画像を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new DOMException('decode', 'InvalidStateError');
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(broken));
    const file = image(6 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledWith(broken);
  });

  it('R6: 描けない・書き出せないときも元の画像を返し、読んだ画像を手放す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bitmap = stubBitmap(5000, 5000);
    const file = image(6 * MB);
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    await expect(fitImage(file, limits)).resolves.toBe(file);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledTimes(2);
    expect(bitmap.close).toHaveBeenCalledTimes(2);
  });

  it.each([
    [100, 100, 1],
    [200, 100, 2],
  ])('R6: いくら縮めても収まらなければ、あきらめて元の画像を返す（%i×%i）', async (w, h, last) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubBitmap(w, h);
    bytes = [6 * MB];
    const file = image(6 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledTimes(1);
    expect(made.at(-1)?.slice(0, 2)).toEqual([last, 1]);
  });
});

describe('fitImage の軽くする指定（light-photos.md）', () => {
  const KB = 1024;
  const light = (file: File) => fitImage(file, limits, true);

  it.each([
    [4032, 3024, 2048, 1536],
    [3024, 4032, 1536, 2048],
    // 横が縦の 1.8 倍の手前まで
    [3599, 2000, 2048, 1138],
    // 縦に長い画像は、横いっぱいに出してもぼやけないよう、幅を 1300 画素より小さくしない
    [2160, 3840, 1300, 2311],
    [1080, 4000, 1080, 4000],
    [2000, 9000, 910, 4096],
  ])('R1: %i×%i の写真を、軽い JPEG（%i×%i）にする', async (w, h, ow, oh) => {
    const bitmap = stubBitmap(w, h);
    bytes = [600 * KB];
    const photo = await light(image(4 * MB));
    expect(made).toEqual([[ow, oh, 'image/jpeg', 0.85]]);
    expect([photo.name, photo.type]).toEqual(['photo', 'image/jpeg']);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('R1: 2048 画素に収まっていても、重ければ画素数を保って作り直す', async () => {
    stubBitmap(2048, 1365);
    bytes = [500 * KB];
    await light(image(2 * MB));
    expect(made).toEqual([[2048, 1365, 'image/jpeg', 0.85]]);
  });

  it('R2: 500 KB ちょうどの画像は触らず、1 バイトでも超えれば軽くする', async () => {
    stubBitmap(4000, 3000);
    bytes = [200 * KB];
    const small = image(500 * KB);
    await expect(light(small)).resolves.toBe(small);
    expect(made).toEqual([]);
    const over = image(500 * KB + 1);
    await expect(light(over)).resolves.not.toBe(over);
  });

  it('R2: 2 割以上軽くならなければ、選んだファイルのまま返す', async () => {
    stubBitmap(1600, 1200);
    const file = image(1000 * KB);
    bytes = [800 * KB + 1];
    await expect(light(file)).resolves.toBe(file);
    made = [];
    bytes = [800 * KB];
    await expect(light(file)).resolves.not.toBe(file);
  });

  it('R3: 透過のある PNG は、透過を残して画素数だけを減らす', async () => {
    stubBitmap(3000, 3000);
    clearRow = 2047;
    const logo = await light(image(3 * MB, 'image/png'));
    expect(made).toEqual([[2048, 2048, 'image/png', undefined]]);
    expect(logo.type).toBe('image/png');
  });

  it('R3: 透過の無い PNG は、5 MB までなら PNG のまま画素数だけを減らし、5 MB を超えていれば JPEG にする', async () => {
    stubBitmap(5000, 5000);
    const logo = await light(image(5 * MB, 'image/png'));
    expect(logo.type).toBe('image/png');
    expect(made).toEqual([[2048, 2048, 'image/png', undefined]]);
    made = [];
    const photo = await light(image(5 * MB + 1, 'image/png'));
    expect(photo.type).toBe('image/jpeg');
    expect(made).toEqual([[2048, 2048, 'image/jpeg', 0.85]]);
  });

  it('R6: 画素数だけが上限を超える PNG が、減らしても 5 MB を超えるなら JPEG にする', async () => {
    stubBitmap(5000, 5000);
    bytes = [5 * MB + 1, MB];
    const reduced = await light(image(4 * MB, 'image/png'));
    expect(reduced.type).toBe('image/jpeg');
  });

  it('R3: 上限に収まっていた PNG は、作り直すと 5 MB を超えて重くなるなら、JPEG にせず元のまま返す', async () => {
    // 減色した PNG は、キャンバスから書き出すとフルカラーになって重くなる
    stubBitmap(2048, 2048);
    bytes = [5 * MB + 1, MB];
    const reduced = image(2 * MB, 'image/png');
    await expect(light(reduced)).resolves.toBe(reduced);
    expect(made).toEqual([[2048, 2048, 'image/png', undefined]]);
  });

  it('R3: 向きを EXIF に持つ写真は、見たままの向きの大きさで縮める', async () => {
    // createImageBitmap は向きを当てた大きさを返す
    stubBitmap(3024, 4032);
    await light(image(3 * MB, 'image/jpeg', TURNED));
    expect(made).toEqual([[1536, 2048, 'image/jpeg', 0.85]]);
  });

  it.each([
    [4096, 4096, 5 * MB, 2048, 2048],
    [1300, 4000, 2 * MB, 1300, 4000],
    [1301, 4000, 2 * MB, 1300, 3997],
  ])('R1: 境界の %i×%i・%i バイトは %i×%i にする', async (w, h, size, ow, oh) => {
    stubBitmap(w, h);
    await light(image(size));
    expect(made).toEqual([[ow, oh, 'image/jpeg', 0.85]]);
  });

  it('R4: 横が縦の 1.8 倍以上の画像（360 度写真かもしれない）は、いままでどおり上限にだけ合わせる', async () => {
    stubBitmap(3600, 2000);
    const wide = image(4 * MB);
    await expect(light(wide)).resolves.toBe(wide);
    expect(made).toEqual([]);
    stubBitmap(8192, 4096);
    await light(image(4 * MB));
    expect(made).toEqual([[4096, 2048, 'image/jpeg', 0.92]]);
  });

  it('R5: 動く PNG は動いたまま残す。上限を超えるときだけ縮める', async () => {
    const [acTL, IDAT] = ['acTL', 'IDAT'].map((name) => [...new TextEncoder().encode(name)]);
    const head = [...PNG, 0, 0, 0, 8, ...(acTL as number[]), 0, 0, ...(IDAT as number[])];
    stubBitmap(1000, 1000);
    const moving = image(3 * MB, 'image/png', head);
    await expect(light(moving)).resolves.toBe(moving);
    await expect(light(image(6 * MB, 'image/png', head))).resolves.not.toBe(moving);
    expect(made[0]?.slice(0, 2)).toEqual([1000, 1000]);
    // 絵の本体の中に、たまたま同じ並びがあっても、動く PNG とはみなさない
    const still = [...PNG, ...(IDAT as number[]), ...(acTL as number[]), 0];
    const file = image(3 * MB, 'image/png', still);
    await expect(light(file)).resolves.not.toBe(file);
  });

  it('R6: 画素数が上限を超える画像は、2 割軽くならなくても作り直したものを返す', async () => {
    stubBitmap(4097, 4000);
    const file = image(600 * KB);
    bytes = [590 * KB];
    await expect(light(file)).resolves.not.toBe(file);
  });

  it('R6: 500 KB 以下でも、画素数が上限を超える画像は 2048 画素にする（4096 画素で作り直すと、元より重くなる）', async () => {
    stubBitmap(4961, 7016);
    await light(image(400 * KB));
    expect(made).toEqual([[1448, 2048, 'image/jpeg', 0.85]]);
  });

  it('R6: チャット欄（上限 10 MB）から送る画像も、軽くするときは LP の上限の 5 MB に収める', async () => {
    const chat = { bytes: 10 * MB, width: 8192, height: 4096 };
    stubBitmap(4000, 4000);
    clearRow = 0;
    bytes = [6 * MB, 5 * MB];
    await fitImage(image(9 * MB, 'image/png'), chat, true);
    expect(made.map(([w]) => w)).toEqual([2048, 1638]);
    // 5 MB を超えていれば、2 割軽くならなくても作り直したものを使う
    made = [];
    bytes = [5 * MB];
    const file = image(5 * MB + 1, 'image/png');
    await expect(fitImage(file, chat, true)).resolves.not.toBe(file);
  });

  it('決定 5: チャット欄から送る画像は、LP の画素数の上限（4096）を超えていれば、軽くても・2 割軽くならなくても収める', async () => {
    const chat = { bytes: 10 * MB, width: 8192, height: 4096 };
    stubBitmap(5000, 3500);
    bytes = [590 * KB];
    const heavy = image(600 * KB);
    await expect(fitImage(heavy, chat, true)).resolves.not.toBe(heavy);
    await fitImage(image(400 * KB), chat, true);
    expect(made).toEqual([
      [2048, 1434, 'image/jpeg', 0.85],
      [2048, 1434, 'image/jpeg', 0.85],
    ]);
  });

  it('R6: 作り直せなければ、ログに残して元の画像を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubBitmap(4000, 3000);
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    const file = image(3 * MB);
    await expect(light(file)).resolves.toBe(file);
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe('fitImage（image-formats.md）', () => {
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
  const webp = (chunks: string) => [...ascii('RIFF'), 0, 0, 0, 0, ...ascii(`WEBP${chunks}`)];
  /** 先頭の箱（長さ・ftyp・主な種類・版・互換の種類） */
  const boxed = (major: string, others = '') => [
    ...[0, 0, 0, 16 + others.length],
    ...ascii(`ftyp${major}`),
    ...[0, 0, 0, 0],
    ...ascii(others),
  ];
  const KB = 1024;
  const WEBP = webp('VP8 ');
  const LOGO = webp('VP8L');
  const background = { bytes: 10 * MB, width: 8192, height: 4096 };

  it.each([
    ['WebP', WEBP],
    ['AVIF', boxed('avif', 'mif1miaf')],
    ['AVIF（主な種類は mif1）', boxed('mif1', 'avifmiaf')],
    ['HEIC', boxed('heic', 'mif1')],
    ['HEIC（主な種類は mif1）', boxed('mif1', 'heic')],
  ])('R1: %s は、上限に収まっていて軽くても、同じ大きさの JPEG に直す', async (_name, head) => {
    const bitmap = stubBitmap(1200, 800);
    // 直すと元より重くなっても、元のファイルは使えないので直したものを返す
    bytes = [300 * KB];
    const made1 = await fitImage(image(90 * KB, 'image/webp', head), limits);
    expect(made).toEqual([[1200, 800, 'image/jpeg', 0.92]]);
    expect(made1.type).toBe('image/jpeg');
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('R1: ブラウザの言う種類ではなく、中身で見分ける', async () => {
    stubBitmap(1200, 800);
    const named = await fitImage(image(90 * KB, 'image/jpeg', WEBP), limits);
    expect(named.type).toBe('image/jpeg');
    expect(made).toHaveLength(1);
  });

  it('R2: LP に使う写真は、軽くするときと同じ大きさ・画質にする', async () => {
    stubBitmap(4032, 3024);
    await fitImage(image(90 * KB, 'image/webp', WEBP), limits, true);
    expect(made).toEqual([[2048, 1536, 'image/jpeg', 0.85]]);
  });

  it('R2: 上限のバイト数に収まるまで、画質と大きさを下げる', async () => {
    stubBitmap(8192, 4096);
    bytes = [11 * MB, 10 * MB];
    await fitImage(image(9 * MB, 'image/webp', WEBP), background);
    expect(made).toEqual([
      [8192, 4096, 'image/jpeg', 0.92],
      [8192, 4096, 'image/jpeg', 0.8],
    ]);
  });

  it('R3: 透過のある画像は、透過の残る PNG にする', async () => {
    stubBitmap(600, 600);
    clearRow = 0;
    const logo = await fitImage(image(20 * KB, 'image/webp', WEBP), limits, true);
    expect(logo.type).toBe('image/png');
  });

  it('R3: 劣化の無い WebP のロゴ・図は、LP では縁をにじませないように PNG にする（横長でも同じ）', async () => {
    stubBitmap(600, 600);
    await fitImage(image(20 * KB, 'image/webp', LOGO), limits, true);
    stubBitmap(1200, 300);
    await fitImage(image(20 * KB, 'image/webp', LOGO), limits, true);
    // 元が 5 MB を超えていても、縮めた PNG が収まれば PNG のまま
    stubBitmap(4000, 4000);
    await fitImage(image(6 * MB, 'image/webp', LOGO), limits, true);
    stubBitmap(1200, 300);
    // PNG では上限に収まらない写真は JPEG にする
    bytes = [MB, MB, MB, 6 * MB, MB];
    await fitImage(image(20 * KB, 'image/webp', LOGO), limits, true);
    // 360 度背景・かざす画像では JPEG
    await fitImage(image(20 * KB, 'image/webp', LOGO), background);
    expect(made).toEqual([
      [600, 600, 'image/png', undefined],
      [1200, 300, 'image/png', undefined],
      [2048, 2048, 'image/png', undefined],
      [1200, 300, 'image/png', undefined],
      [1200, 300, 'image/jpeg', 0.92],
      [1200, 300, 'image/jpeg', 0.92],
    ]);
  });

  it.each([
    ['HEIC', boxed('heic', 'mif1')],
    ['WebP', WEBP],
    ['AVIF', boxed('avif')],
  ])(
    'R4: このブラウザが %s を読めなければ、種類の名前と次にすることを伝えて断る',
    async (name, head) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => {
          throw new Error('decode');
        }),
      );
      await expect(fitImage(image(MB, '', head), limits)).rejects.toThrow(
        `${name} の画像を、このブラウザでは使える形に直せませんでした。JPEG か PNG で保存し直してから選んでください`,
      );
      expect(log).toHaveBeenCalledTimes(1);
    },
  );

  it('R5: 動画など、画像でない中身はそのまま返す（サーバーが断る）', async () => {
    stubBitmap(100, 100);
    for (const head of [boxed('isom', 'avc1mp41'), ascii('RIFF0000WAVE'), ascii('GIF89a')]) {
      const file = image(MB, '', head);
      await expect(fitImage(file, limits)).resolves.toBe(file);
    }
    expect(made).toEqual([]);
  });
});
