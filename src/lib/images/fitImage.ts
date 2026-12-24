import type { ImageLimits } from '../ar360/images';
import { jpegOrientation, orientedSize } from './jpegOrientation';

/** バイト数の上限に収まるまで、この順に画質を下げる。足りなければ大きさを STEP 倍にして初めから試す */
const JPEG_TRIES = [
  ['image/jpeg', 0.92],
  ['image/jpeg', 0.8],
  ['image/jpeg', 0.65],
] as const;
const PNG_TRIES = [['image/png', undefined]] as const;
const STEP = 0.8;
/** 透過を調べるときに一度に読む行の数（全部を一度に読むと、大きな画像で 100MB を超える） */
const ROWS = 256;
/** 種類と向き（EXIF）を読むための、先頭の長さ。EXIF は画像の本体より前にあり、1 つ 64KB まで */
const HEAD_BYTES = 256 * 1024;

const startsWith = (data: Uint8Array, bytes: number[]) => bytes.every((b, i) => data[i] === b);

/**
 * 上限を超える画像を、縦横の比を保って上限に収まるように縮める（docs/specs/upload-auto-fit.md）。
 * 収まっている画像・縮められない画像は、選んだファイルのまま返す（断るかは呼び出し側とサーバーが決める）
 */
export async function fitImage(file: File, limits: ImageLimits): Promise<File> {
  try {
    // ブラウザの言う種類（file.type）は名前の拡張子から決まり、中身と違うことがある
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    const jpeg = startsWith(head, [0xff, 0xd8, 0xff]);
    if (!jpeg && !startsWith(head, [0x89, 0x50, 0x4e, 0x47])) return file;
    const bitmap = await createImageBitmap(file);
    try {
      if (file.size <= limits.bytes && fits(bitmap, jpegOrientation(head), limits)) return file;
      const blob = await shrink(bitmap, limits, jpeg);
      return new File([blob], file.name, { type: blob.type });
    } finally {
      // 1 億画素の写真では 400MB ほど使うので、回収を待たずに手放す
      bitmap.close();
    }
  } catch (error) {
    console.error(error);
    return file;
  }
}

/** 見た大きさも、サーバーが比べる記録上の大きさ（向きを当てる前）も、上限に収まっているか */
function fits({ width, height }: ImageBitmap, orientation: number, limits: ImageLimits): boolean {
  const stored = orientedSize(width, height, orientation);
  return [{ width, height }, stored].every(
    (size) => size.width <= limits.width && size.height <= limits.height,
  );
}

async function shrink(bitmap: ImageBitmap, limits: ImageLimits, jpeg: boolean): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('canvas の 2D を使えません');
  const draw = (scale: number) => {
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    // 360 度背景に使えるかは、ちょうど 2:1 かで見分ける。別々に丸めると 1 画素ずれて、ゆがむ画像とみなされる
    canvas.width =
      bitmap.width === bitmap.height * 2
        ? canvas.height * 2
        : Math.max(1, Math.round(bitmap.width * scale));
    // 大きさを変えると設定が初めに戻るので、毎回設定する
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  };
  let scale = Math.min(1, limits.width / bitmap.width, limits.height / bitmap.height);
  draw(scale);
  const tries = jpeg || isOpaque(canvas, context) ? JPEG_TRIES : PNG_TRIES;
  while (true) {
    for (const [type, quality] of tries) {
      const blob = await encode(canvas, type, quality);
      if (blob.size <= limits.bytes) return blob;
    }
    // 2:1 の画像は 2×1 で止まる
    if (canvas.width <= 2 && canvas.height === 1) throw new Error('画像を上限まで縮められません');
    scale *= STEP;
    draw(scale);
  }
}

function isOpaque(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D): boolean {
  for (let y = 0; y < canvas.height; y += ROWS) {
    const rows = Math.min(ROWS, canvas.height - y);
    const { data } = context.getImageData(0, y, canvas.width, rows);
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  }
  return true;
}

/** キャンバスの絵を画像のファイルの中身にする */
export function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const done = (blob: Blob | null) =>
      blob === null ? reject(new Error('画像を書き出せません')) : resolve(blob);
    canvas.toBlob(done, type, quality);
  });
}
