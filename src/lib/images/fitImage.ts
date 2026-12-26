import { type ImageLimits, LP_IMAGE_LIMITS } from '../ar360/images';
import { jpegOrientation, orientedSize } from './jpegOrientation';

/** バイト数の上限に収まるまで、この順に画質を下げる。足りなければ大きさを STEP 倍にして初めから試す */
const JPEG_TRIES = [
  ['image/jpeg', 0.92],
  ['image/jpeg', 0.8],
  ['image/jpeg', 0.65],
] as const;
const PNG_TRIES = [['image/png', undefined]] as const;
/** 軽くするとき（docs/specs/light-photos.md）。スマホの画面いっぱい（1290 画素ほど）に出しても粗く見えない大きさ */
const LIGHT_SIDE = 2048;
/** 縦に長い画像は、横いっぱいに出してもぼやけないよう、幅をこれより小さくしない */
const LIGHT_WIDTH = 1300;
const LIGHT_JPEG_TRIES = [['image/jpeg', 0.85], ...JPEG_TRIES.slice(1)] as const;
/** 5 MB までの PNG はロゴ・図が多いので、縁をにじませないよう、収まる限り PNG のまま使う。それより重い PNG は写真が多く、JPEG にする */
const LIGHT_PNG_TRIES = [...PNG_TRIES, ...LIGHT_JPEG_TRIES] as const;
/** これより重い画像だけを軽くする */
const LIGHT_FROM_BYTES = 500 * 1024;
/** 作り直してこの割合より大きければ、画質を落とすだけ損なので元のまま使う */
const LIGHT_WORTH = 0.8;
/** 横が縦のこの倍以上の画像は、360 度背景に使うかもしれないので軽くしない */
const WIDE = 1.8;
const STEP = 0.8;
/** 透過を調べるときに一度に読む行の数（全部を一度に読むと、大きな画像で 100MB を超える） */
const ROWS = 256;
/** 種類と向き（EXIF）を読むための、先頭の長さ。EXIF は画像の本体より前にあり、1 つ 64KB まで */
const HEAD_BYTES = 256 * 1024;

type Tries = readonly (readonly [string, number | undefined])[];

const startsWith = (data: Uint8Array, bytes: number[]) => bytes.every((b, i) => data[i] === b);
const latin1 = (data: Uint8Array) => new TextDecoder('latin1').decode(data);

/** AR ページに使えないので、いつも JPEG・PNG に直す画像の種類（docs/specs/image-formats.md）。ほかは null */
function convertedFormat(head: Uint8Array): 'WebP' | 'AVIF' | 'HEIC' | null {
  // 4〜7 バイト目はファイルの長さ
  if (/^RIFF.{4}WEBP/s.test(latin1(head.subarray(0, 12)))) return 'WebP';
  // AVIF・HEIC は MP4 と同じ箱の形で、先頭の ftyp に種類の名前が並ぶ。箱の長さは 256 バイトに満たない
  const brands = latin1(head.subarray(4, head[3]));
  if (!brands.startsWith('ftyp')) return null;
  if (/avi[fs]/.test(brands)) return 'AVIF';
  return /hei[cxms]|mif1/.test(brands) ? 'HEIC' : null;
}

/**
 * 上限を超える画像を、縦横の比を保って上限に収まるように縮める（docs/specs/upload-auto-fit.md）。
 * 収まっている画像・縮められない画像は、選んだファイルのまま返す（断るかは呼び出し側とサーバーが決める）。
 * light なら、上限に収まっている重い写真も、AR ページが早く開くように軽くする（docs/specs/light-photos.md）。
 * WebP・AVIF・HEIC は必ず JPEG・PNG に直し、直せなければ投げる（文言をそのまま出す。docs/specs/image-formats.md）
 */
export async function fitImage(file: File, limits: ImageLimits, light = false): Promise<File> {
  let format: ReturnType<typeof convertedFormat> = null;
  try {
    // ブラウザの言う種類（file.type）は名前の拡張子から決まり、中身と違うことがある
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    const jpeg = startsWith(head, [0xff, 0xd8, 0xff]);
    format = convertedFormat(head);
    if (!jpeg && !startsWith(head, [0x89, 0x50, 0x4e, 0x47]) && format === null) return file;
    const bitmap = await createImageBitmap(file);
    try {
      const lighten = light && bitmap.width < bitmap.height * WIDE;
      // チャット欄の上限（10 MB・8192 画素）で届く写真も、LP に使えるように LP の上限に収める
      const bounds = lighten ? LP_IMAGE_LIMITS : limits;
      const fitting =
        format === null && file.size <= bounds.bytes && fits(bitmap, jpegOrientation(head), bounds);
      const heavy = lighten && file.size > LIGHT_FROM_BYTES && (jpeg || !moves(head));
      if (fitting && !heavy) return file;
      // 上限に収まっていた画像は、重くなれば元のまま使うので、収めるために画質や画素数をさらに下げない
      const bytes = fitting ? Number.POSITIVE_INFINITY : bounds.bytes;
      const size = lighten ? lightSize(bitmap) : limits;
      // 劣化の無い WebP はロゴ・図が多い
      const lossless = format === 'WebP' && latin1(head).includes('VP8L');
      const photo = jpeg || (format !== null && !lossless) || file.size > LP_IMAGE_LIMITS.bytes;
      const lightTries = photo ? LIGHT_JPEG_TRIES : LIGHT_PNG_TRIES;
      const plainTries = light && lossless ? [...PNG_TRIES, ...JPEG_TRIES] : JPEG_TRIES;
      const opaqueTries = lighten ? lightTries : plainTries;
      const blob = await shrink(bitmap, { ...size, bytes }, jpeg, opaqueTries);
      if (fitting && blob.size > file.size * LIGHT_WORTH) return file;
      return new File([blob], file.name, { type: blob.type });
    } finally {
      // 1 億画素の写真では 400MB ほど使うので、回収を待たずに手放す
      bitmap.close();
    }
  } catch (error) {
    console.error(error);
    if (format !== null) {
      throw new Error(
        `${format} の画像を、このブラウザでは使える形に直せませんでした。JPEG か PNG で保存し直してから選んでください`,
      );
    }
    return file;
  }
}

/** 軽くするときの大きさ */
function lightSize({ width, height }: ImageBitmap): Pick<ImageLimits, 'width' | 'height'> {
  const tall = Math.round((LIGHT_WIDTH * height) / width);
  return {
    width: LIGHT_SIDE,
    height: Math.min(LP_IMAGE_LIMITS.height, Math.max(LIGHT_SIDE, tall)),
  };
}

/** 動く PNG か（動きを表す acTL は、絵の本体より前にある）。作り直すと 1 枚目の絵だけになる */
function moves(head: Uint8Array): boolean {
  const text = latin1(head);
  return text.slice(0, text.indexOf('IDAT')).includes('acTL');
}

/** 見た大きさも、サーバーが比べる記録上の大きさ（向きを当てる前）も、上限に収まっているか */
function fits({ width, height }: ImageBitmap, orientation: number, limits: ImageLimits): boolean {
  const stored = orientedSize(width, height, orientation);
  return [{ width, height }, stored].every(
    (size) => size.width <= limits.width && size.height <= limits.height,
  );
}

async function shrink(
  bitmap: ImageBitmap,
  limits: ImageLimits,
  jpeg: boolean,
  /** 透過の無い画像の書き出し方 */
  opaqueTries: Tries,
): Promise<Blob> {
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
  const opaque = jpeg || isOpaque(canvas, context);
  const tries = opaque ? opaqueTries : PNG_TRIES;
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
