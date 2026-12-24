import { decode as decodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import { checkPng } from '../images/checkPng.ts';
import { imageInfo } from '../images/imageInfo.ts';
import { jpegOrientation, orientedSize } from '../images/jpegOrientation.ts';

/**
 * かざす画像の切り出し（8th Wall の image-target-cli の CropGeometry と同じ形）。
 * isRotated のときは、画像を 90 度右に回した後の大きさと位置で表す
 */
export type TargetCrop = {
  left: number;
  top: number;
  width: number;
  height: number;
  isRotated: boolean;
  originalWidth: number;
  originalHeight: number;
};

/** エンジンは 480×640 画素以上の範囲から認識用のデータを作る（image-target-cli の minimumWidth / minimumHeight） */
const MIN_SHORT = 480;
const MIN_LONG = 640;
const MAX_LONG = 4096;
const LUMINANCE_WIDTH = 480;
const LUMINANCE_HEIGHT = 640;
const GUIDE_LONG = 512;

/** 生成ページのフォルダに置く、エンジンが読む認識用のデータの名前 */
export const TARGET_JSON = 'target.json';

/**
 * 模様が少なく認識しにくいとみなす特徴点の数（480×640 の白黒画像の FAST の角の数）。
 * 無地や大きな文字だけの画像は数十、写真や模様の多い印刷物は数千になる
 */
export const LOW_DETAIL_FEATURES = 200;

export function fitsTarget(width: number, height: number): boolean {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  return short >= MIN_SHORT && long >= MIN_LONG && long <= MAX_LONG;
}

/** 中央のできるだけ大きい 3:4 の範囲。横長は 90 度回して縦長として切り出す（image-target-cli の既定と同じ） */
export function targetCrop(width: number, height: number): TargetCrop {
  const isRotated = width > height;
  const [w, h] = isRotated ? [height, width] : [width, height];
  const base = { isRotated, originalWidth: w, originalHeight: h };
  if (w / 3 > h / 4) {
    const cropped = Math.round((h * 3) / 4);
    return { left: Math.round((w - cropped) / 2), top: 0, width: cropped, height: h, ...base };
  }
  const cropped = Math.round((w * 4) / 3);
  return { left: 0, top: Math.round((h - cropped) / 2), width: w, height: cropped, ...base };
}

const stem = (file: string) => file.replace(/\.(jpg|png)$/, '');
/** 認識用の白黒画像（480×640）の名前 */
export const luminanceFile = (file: string) => `${stem(file)}-target.png`;
/** 「画像にかざしてください」の案内に出す縮小画像の名前 */
export const guideFile = (file: string) => `${stem(file)}-guide.png`;

/** エンジンに渡す認識用のデータ（image-target-cli が出力する JSON と同じ形） */
export function targetJson(file: string, crop: TargetCrop) {
  return {
    imagePath: luminanceFile(file),
    name: 'target',
    type: 'PLANAR',
    properties: crop,
    resources: {
      croppedImage: luminanceFile(file),
      thumbnailImage: guideFile(file),
      luminanceImage: luminanceFile(file),
    },
    userMetadataIsJson: true,
    loadAutomatically: false,
    created: 0,
    updated: 0,
  };
}

type Rgba = { width: number; height: number; data: Uint8Array };

/** EXIF の向き（1〜8）の画像の、見たときの (x, y) の画素が、保存された画素のどこにあるか */
function sourceOf(orientation: number, width: number, height: number) {
  const maps: Record<number, (x: number, y: number) => [number, number]> = {
    2: (x, y) => [width - 1 - x, y],
    3: (x, y) => [width - 1 - x, height - 1 - y],
    4: (x, y) => [x, height - 1 - y],
    5: (x, y) => [y, x],
    6: (x, y) => [y, height - 1 - x],
    7: (x, y) => [width - 1 - y, height - 1 - x],
    8: (x, y) => [width - 1 - y, x],
  };
  return maps[orientation];
}

/** EXIF の向きを当てる（ブラウザが表示する向き、つまり印刷される向きにそろえる） */
function orient(image: Rgba, orientation: number): Rgba {
  const source = sourceOf(orientation, image.width, image.height);
  if (source === undefined) return image;
  const { width, height } = orientedSize(image.width, image.height, orientation);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [sx, sy] = source(x, y);
      const from = (sy * image.width + sx) * 4;
      data.set(image.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

function decodeImage(data: Buffer): Rgba | null {
  const info = imageInfo(data);
  if (info === null) return null;
  try {
    if (info.type === 'png') {
      checkPng(data);
      return PNG.sync.read(data);
    }
    const image = decodeJpeg(data, { useTArray: true, formatAsRGBA: true });
    return orient(image, jpegOrientation(data));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** 透明な部分は白地（印刷物の紙の色）に重ねた色にする */
function channel(image: Rgba, i: number, c: number): number {
  const alpha = (image.data[i + 3] as number) / 255;
  return (image.data[i + c] as number) * alpha + 255 * (1 - alpha);
}

function grayscale(image: Rgba): Float32Array {
  const gray = new Float32Array(image.width * image.height);
  for (let p = 0; p < gray.length; p++) {
    const i = p * 4;
    gray[p] =
      0.2126 * channel(image, i, 0) + 0.7152 * channel(image, i, 1) + 0.0722 * channel(image, i, 2);
  }
  return gray;
}

/**
 * 縮小（面積の平均）。source(x, y) は縮める前の画像の 1 画素の値で、出力の 1 画素は
 * 対応する範囲の画素の平均にする（間引くとモアレが出て、認識の特徴点が変わる）
 */
function shrink(
  width: number,
  height: number,
  outWidth: number,
  outHeight: number,
  source: (x: number, y: number) => number,
): Float32Array {
  const out = new Float32Array(outWidth * outHeight);
  const sx = width / outWidth;
  const sy = height / outHeight;
  for (let oy = 0; oy < outHeight; oy++) {
    const y0 = Math.floor(oy * sy);
    const y1 = Math.max(y0 + 1, Math.floor((oy + 1) * sy));
    for (let ox = 0; ox < outWidth; ox++) {
      const x0 = Math.floor(ox * sx);
      const x1 = Math.max(x0 + 1, Math.floor((ox + 1) * sx));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += source(x, y);
      out[oy * outWidth + ox] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

function encodePng(width: number, height: number, planes: Float32Array[]): Buffer {
  const image = new PNG({ width, height });
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) {
      image.data[p * 4 + c] = Math.round((planes[c % planes.length] as Float32Array)[p] as number);
    }
    image.data[p * 4 + 3] = 255;
  }
  return PNG.sync.write(image, { colorType: planes.length === 1 ? 0 : 2 });
}

// FAST の判定に使う、半径 3 の円の上の 16 画素
const CIRCLE = [
  [0, -3],
  [1, -3],
  [2, -2],
  [3, -1],
  [3, 0],
  [3, 1],
  [2, 2],
  [1, 3],
  [0, 3],
  [-1, 3],
  [-2, 2],
  [-3, 1],
  [-3, 0],
  [-3, -1],
  [-2, -2],
  [-1, -3],
] as const;
const FAST_THRESHOLD = 20;
const FAST_RUN = 9;

/** 円の上で、中心より明るい（sign 1）か暗い（sign -1）画素が 9 個以上続くか */
function hasRun(gray: ArrayLike<number>, center: number, offsets: number[], sign: number): boolean {
  const c = gray[center] as number;
  let run = 0;
  // 円をまたいで続く並びも数えるため、2 周する
  for (let k = 0; k < offsets.length * 2; k++) {
    const v = gray[center + (offsets[k % offsets.length] as number)] as number;
    if ((v - c) * sign > FAST_THRESHOLD) {
      run += 1;
      if (run >= FAST_RUN) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

/** 白黒画像の特徴点（FAST の角）の数。認識しにくい画像かの目安にする */
export function countFeatures(gray: ArrayLike<number>, width: number, height: number): number {
  const offsets = CIRCLE.map(([dx, dy]) => dy * width + dx);
  let count = 0;
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const p = y * width + x;
      if (hasRun(gray, p, offsets, 1) || hasRun(gray, p, offsets, -1)) count += 1;
    }
  }
  return count;
}

export type MadeTarget = {
  /** 向きを当てた後の大きさ（スマホの写真は保存された画素の大きさと縦横が入れ替わることがある） */
  width: number;
  height: number;
  /** 認識用の白黒画像（480×640 の PNG） */
  luminance: Buffer;
  /** 案内に出す縮小画像（長辺 512 画素の PNG。回さない） */
  guide: Buffer;
  features: number;
  crop: TargetCrop;
};

/** かざす画像から、認識用の白黒画像・案内の縮小画像・特徴点の数を作る。画像として読めなければ null */
export function makeTarget(data: Buffer): MadeTarget | null {
  const image = decodeImage(data);
  if (image === null) return null;
  const { width, height } = image;
  const crop = targetCrop(width, height);
  const gray = grayscale(image);
  // 回した画像の (rx, ry) は元の画像の (ry, height - 1 - rx)（90 度右に回す）
  const rotated = crop.isRotated
    ? (rx: number, ry: number) => gray[(height - 1 - rx) * width + ry] as number
    : (rx: number, ry: number) => gray[ry * width + rx] as number;
  const luminance = shrink(crop.width, crop.height, LUMINANCE_WIDTH, LUMINANCE_HEIGHT, (x, y) =>
    rotated(crop.left + x, crop.top + y),
  );
  const scale = GUIDE_LONG / Math.max(width, height);
  const gw = Math.round(width * scale);
  const gh = Math.round(height * scale);
  const color = [0, 1, 2].map((c) =>
    shrink(width, height, gw, gh, (x, y) => channel(image, (y * width + x) * 4, c)),
  );
  return {
    luminance: encodePng(LUMINANCE_WIDTH, LUMINANCE_HEIGHT, [luminance]),
    guide: encodePng(gw, gh, color),
    features: countFeatures(luminance, LUMINANCE_WIDTH, LUMINANCE_HEIGHT),
    crop,
    width,
    height,
  };
}
