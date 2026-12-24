import { PHOTO_FRAMES } from '../ar360/config';

/**
 * 写真の枠の見本を付ける選択肢の value。stars・hearts・confetti・snow のような値は、
 * LP の背景の模様や周囲の演出でも使われるので、前置きを付けて区別する（docs/specs/photo-frame-choice-samples.md）
 */
const PREFIX = 'frame-';

const frames: readonly string[] = PHOTO_FRAMES.filter((frame) => frame !== 'none');

/** 選択肢の value が指す写真の枠。枠の見本の選択肢でなければ undefined */
export function samplePhotoFrame(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const frame = value.slice(PREFIX.length);
  return frames.includes(frame) ? frame : undefined;
}

/** 見本の画像。public/ から配る */
export const photoFrameSampleImage = (frame: string) => `/photo-frames/${frame}.jpg`;
