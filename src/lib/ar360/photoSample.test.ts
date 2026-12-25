import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ar360Config } from './config';
import { cropFront, decoratesPhoto, drawPhotoSample, SAMPLE_SIZE } from './photoSample';

const lp = { buttonColor: '#d23b5b', buttonTextColor: '#fff0f0' } as Ar360Config['lp'];
const withUi = (ui: object) => ({ ui, lp }) as Ar360Config;
const DAY = new Date(2026, 11, 25);

type Call = { name: string; args: unknown[]; fill: string; font: string };
let calls: Call[];

/** 描いた順に、呼び出しと、そのときの塗りの色・書体を記録する 2D の描画先 */
function recorder(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { fillStyle: '', font: '' };
  return new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      return (...args: unknown[]) => {
        calls.push({ name: key, args, fill: `${target.fillStyle}`, font: `${target.font}` });
        return { width: String(args[0]).length * 10 };
      };
    },
  }) as unknown as CanvasRenderingContext2D;
}

const drawn = (name: string) => calls.filter((c) => c.name === name);

beforeEach(() => {
  calls = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    recorder()) as unknown as HTMLCanvasElement['getContext']);
});

describe('decoratesPhoto（見本を出すか。editor-photo-sample.md の R1）', () => {
  it.each([
    ['枠', { photoFrame: 'gold' }],
    ['文字', { photoCaption: '#春フェス' }],
    ['日付', { photoDate: true }],
    ['QR コード（photo-qr.md の R8）', { photoQr: true }],
  ])('%s があれば出す。撮影ボタンを出さなければ出さない', (_name, ui) => {
    expect(decoratesPhoto(withUi({ photo: 'bottom', ...ui }))).toBe(true);
    expect(decoratesPhoto(withUi({ photo: 'none', ...ui }))).toBe(false);
    expect(decoratesPhoto(withUi(ui))).toBe(false);
  });

  it.each([
    ['設定に無い', {}],
    ['なし・空・OFF', { photoFrame: 'none', photoCaption: '', photoDate: false, photoQr: false }],
    ['空白だけの文字', { photoCaption: ' 　' }],
  ])('%s なら出さない（写真は画面そのまま）', (_name, ui) => {
    expect(decoratesPhoto(withUi({ photo: 'top', ...ui }))).toBe(false);
  });
});

describe('cropFront（背景の正面を切り抜く。R3）', () => {
  it('360 度画像の中央を、写真の比のまま写す', () => {
    const image = new Image();
    Object.defineProperties(image, {
      naturalWidth: { value: 6000 },
      naturalHeight: { value: 3000 },
    });
    const picture = cropFront(image);
    expect([picture.width, picture.height]).toEqual([SAMPLE_SIZE.width, SAMPLE_SIZE.height]);
    type Args = [unknown, number, number, number, number, ...number[]];
    const [[source, x, y, w, h, ...to]] = drawn('drawImage').map((c) => c.args) as [Args];
    expect(source).toBe(image);
    expect(x + w / 2).toBe(3000);
    expect(y + h / 2).toBe(1500);
    expect(w / h).toBeCloseTo(3 / 4, 10);
    expect(to).toEqual([0, 0, SAMPLE_SIZE.width, SAMPLE_SIZE.height]);
  });
});

describe('cropFront の向き（background-front.md の R5）', () => {
  const image = new Image();
  Object.defineProperties(image, { naturalWidth: { value: 6000 }, naturalHeight: { value: 3000 } });
  /** 切り抜いた範囲の、画像の中での中央の x */
  const centers = () =>
    drawn('drawImage').map(({ args }) => (args[1] as number) + (args[3] as number) / 2);

  it('正面にした向きを中央にして切り抜く', () => {
    cropFront(image, 90);
    expect(centers()).toEqual([4500]);
    calls = [];
    cropFront(image, -90);
    expect(centers()).toEqual([1500]);
  });

  it.each([180, -180])('画像の端をまたぐ %d 度では、反対の端の続きも並べて描く', (turn) => {
    cropFront(image, turn);
    expect(centers()).toEqual([6000, 0]);
  });
});

describe('drawPhotoSample（見本を描く。R2・R6）', () => {
  const ui = { photo: 'bottom', photoCaption: ' #春フェス ', photoDate: true, photoFrame: 'white' };

  it('枠・文字・日付を、撮った写真と同じ大きさの決まりで描き、枠の内側に景色を重ねる', () => {
    const canvas = document.createElement('canvas');
    canvas.style.fontFamily = 'serif';
    document.body.append(canvas);
    const picture = document.createElement('canvas');
    drawPhotoSample(canvas, withUi(ui), picture, DAY);
    // ふちは短い辺（540）の 6%。下は 2 行の帯（540 × 0.055 × 3.6）と、線から離す幅（540 × 0.045）
    expect([canvas.width, canvas.height]).toEqual([540 + 32 * 2, 32 + 720 + 107 + 24]);
    expect(drawn('fillText').map((c) => c.args[0])).toEqual(['#春フェス', '2026.12.25']);
    for (const { fill, font } of drawn('fillText')) {
      expect(fill).toBe('#2b2b2b');
      expect(font).toMatch(/^700 [\d.]+px serif$/);
    }
    expect(drawn('drawImage').map((c) => c.args)).toEqual([[picture, 32, 32]]);
    canvas.remove();
  });

  it('景色が無ければ、写真の部分を灰色にして、文字は見せる', () => {
    const canvas = document.createElement('canvas');
    drawPhotoSample(canvas, withUi({ ...ui, photoFrame: undefined }), null, DAY);
    expect(drawn('drawImage')).toEqual([]);
    expect(drawn('fillRect').at(-1)).toMatchObject({ args: [0, 0, 540, 720], fill: '#dddddd' });
    // 枠が無ければ、帯は LP のボタンの色
    expect(drawn('fillRect')[0]?.fill).toBe('#d23b5b');
    expect(drawn('fillText')).toHaveLength(2);
  });

  it('文字も日付も無ければ、枠だけを描く', () => {
    const canvas = document.createElement('canvas');
    drawPhotoSample(canvas, withUi({ photo: 'top', photoFrame: 'gold' }), null, DAY);
    expect([canvas.width, canvas.height]).toEqual([604, 784]);
    expect(drawn('fillText')).toEqual([]);
  });

  it('QR コードを入れるときは、例の URL の QR コードを描く（photo-qr.md の R8）', () => {
    const canvas = document.createElement('canvas');
    drawPhotoSample(canvas, withUi({ photo: 'top', photoQr: true }), null, DAY);
    // 短い辺（540）の 22% では 1 マスが 3px を割るので、37 マス（余白込み）を 3px ずつにする。上下の間は 540 の 4%
    expect([canvas.width, canvas.height]).toEqual([540, 720 + 111 + 22 * 2]);
    expect(drawn('fillText').map((c) => c.args[0])).toEqual(['QR コードから体験できます']);
    const white = drawn('fillRect').find((c) => c.fill === '#ffffff');
    expect(white?.args).toEqual([540 - 22 - 111, 720 + 22, 111, 111]);
  });

  it('描画先を使えない環境では、何もしない', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const canvas = document.createElement('canvas');
    const { width, height } = canvas;
    drawPhotoSample(canvas, withUi(ui), null, DAY);
    expect([canvas.width, canvas.height]).toEqual([width, height]);
  });
});
