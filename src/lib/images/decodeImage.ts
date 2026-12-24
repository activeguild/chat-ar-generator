import { decode as decodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import { imageInfo } from './imageInfo';
import { jpegOrientation, orientedSize } from './jpegOrientation';

export type Rgba = { width: number; height: number; data: Uint8Array };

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

/** 画像を画素に直す。向きは EXIF を当てた後。読めなければ null */
export function decodeImage(data: Buffer): Rgba | null {
  const info = imageInfo(data);
  if (info === null) return null;
  try {
    if (info.type === 'png') return PNG.sync.read(data);
    const image = decodeJpeg(data, { useTArray: true, formatAsRGBA: true });
    return orient(image, jpegOrientation(data));
  } catch (error) {
    console.error(error);
    return null;
  }
}
