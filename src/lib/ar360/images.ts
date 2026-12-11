import type { ImagePurpose, Question, UploadedImage } from '../projects/types';
import type { Ar360Config } from './config';

export type ImageLimits = { bytes: number; width: number; height: number };

const MB = 1024 * 1024;

/** アップロードで受け付ける上限。スマホの WebGL のテクスチャの大きさの上限（端末により 4096〜8192）に収める */
export const UPLOAD_LIMITS: ImageLimits = { bytes: 10 * MB, width: 8192, height: 4096 };
/** LP に使う画像の上限（LP は体験の前に開くので、重い画像で始まりを遅らせない） */
export const LP_IMAGE_LIMITS: ImageLimits = { bytes: 5 * MB, width: 4096, height: 4096 };

/** 送る前に画面で断るときの文言（サーバーが断るときと同じ） */
export const IMAGE_MESSAGES = {
  badImage: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
  lpImage: 'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
} as const;

/** 画像のカードの用途。用途を持つ前に保存したカードは LP の上限で受け付けていたので LP とみなす */
export function cardPurpose(question: Question): ImagePurpose {
  return question.purpose ?? 'lp';
}

export function withinLimits(image: UploadedImage, limits: ImageLimits): boolean {
  return (
    image.bytes <= limits.bytes && image.width <= limits.width && image.height <= limits.height
  );
}

function lpFiles(config: Ar360Config): string[] {
  const { lp } = config;
  const files = lp.background.type === 'image' ? [lp.background.file] : [];
  for (const block of lp.blocks) {
    if (block.type === 'image' || block.type === 'logo') files.push(block.file);
  }
  return files;
}

/** 設定が指す画像の名前（重ねない）。書き出すページのフォルダにはこれだけを入れる */
export function imageFiles(config: Ar360Config): string[] {
  const background = config.background.type === 'image' ? [config.background.file] : [];
  return [...new Set([...background, ...lpFiles(config)])];
}

/** 設定が指す画像がアップロード済みで、用途の上限に収まっているかを確かめ、Claude に返す誤りの文を並べる */
export function checkImages(config: Ar360Config, uploads: UploadedImage[]): string[] {
  const find = (file: string) => uploads.find((u) => u.file === file);
  const errors: string[] = [];
  if (config.background.type === 'image' && find(config.background.file) === undefined) {
    errors.push(`背景の画像 ${config.background.file} はアップロードされていません`);
  }
  for (const file of new Set(lpFiles(config))) {
    const image = find(file);
    if (image === undefined) {
      errors.push(`LP の画像 ${file} はアップロードされていません`);
    } else if (!withinLimits(image, LP_IMAGE_LIMITS)) {
      const size = `${image.width}×${image.height}・${(image.bytes / MB).toFixed(1)} MB`;
      errors.push(
        `LP の画像 ${file} は 5 MB 以下・4096×4096 画素以下にしてください（この画像は ${size}）`,
      );
    }
  }
  return errors;
}
