import type { UploadedImage } from '../projects/types';
import type { ImageTrackingConfig } from './config';
import { clamp, hundredths, MAX_POSITION } from './editing';

/** かざす画像を縦横 3 等分したます目の名前。左上から右へ、上から下へ */
export const PLACE_NAMES = [
  '左上',
  '上',
  '右上',
  '左',
  '中央',
  '右',
  '左下',
  '下',
  '右下',
] as const;

type Point = { x: number; y: number };
export type ImagePlace = Point & { name: (typeof PLACE_NAMES)[number] };

/**
 * 部品を置く 9 か所（docs/specs/part-place-picker.md）。位置は、かざす画像の中心が原点で、画像の幅を 1 とする。
 * かざす画像の大きさが分からなければ null
 */
export function imagePlaces(
  config: ImageTrackingConfig,
  uploads: UploadedImage[],
): ImagePlace[] | null {
  const image = uploads.find((u) => u.file === config.target.file);
  if (image === undefined) return null;
  const right = hundredths(1 / 3);
  const top = hundredths(clamp(image.height / image.width / 3, 0, MAX_POSITION));
  return [top, 0, -top].flatMap((y, row) =>
    [-right, 0, right].map((x, column) => ({
      name: PLACE_NAMES[row * 3 + column] as ImagePlace['name'],
      x,
      y,
    })),
  );
}

/** その場所に置いてあるか（3D ビューで動かした値と同じ 0.01 単位で比べる） */
export const isAtPlace = (at: Point, place: Point) =>
  hundredths(at.x) === place.x && hundredths(at.y) === place.y;
