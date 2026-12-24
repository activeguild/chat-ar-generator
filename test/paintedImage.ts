import { encode as encodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';

/** (x, y) の画素の RGBA */
export type Paint = (x: number, y: number) => [number, number, number, number];

export function rgba(width: number, height: number, paint: Paint): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  }
  return data;
}

/** 中身のある PNG（projectServiceFixture の png は大きさだけで、画素を読めない） */
export function paintedPng(width: number, height: number, paint: Paint): Buffer {
  const image = new PNG({ width, height });
  image.data = rgba(width, height, paint);
  return PNG.sync.write(image);
}

export function paintedJpeg(width: number, height: number, paint: Paint): Buffer {
  return encodeJpeg({ width, height, data: rgba(width, height, paint) }, 95).data;
}
