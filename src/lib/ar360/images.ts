import type { Question, UploadedImage, UploadPurpose } from '../projects/types';
import type { Ar360Config, Info, Lp } from './config';

export type ImageLimits = { bytes: number; width: number; height: number };

const MB = 1024 * 1024;

/** アップロードで受け付ける上限。スマホの WebGL のテクスチャの大きさの上限（端末により 4096〜8192）に収める */
export const UPLOAD_LIMITS: ImageLimits = { bytes: 10 * MB, width: 8192, height: 4096 };
/** LP に使う画像の上限（LP は体験の前に開くので、重い画像で始まりを遅らせない） */
export const LP_IMAGE_LIMITS: ImageLimits = { bytes: 5 * MB, width: 4096, height: 4096 };
/** アップロードした 360 度画像と一緒に受け付ける、粗い画像の上限（docs/specs/scene-fast-preview.md） */
export const PREVIEW_LIMITS: ImageLimits = { bytes: 100 * 1024, width: 640, height: 640 };

/** サーバーが断るとき・画面で縮められずに断るときの文言 */
export const IMAGE_MESSAGES = {
  badImage: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
  lpImage: 'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
} as const;

/** アップロードのカードの用途。用途を持つ前に保存したカードは LP の上限で受け付けていたので LP とみなす */
export function cardPurpose(question: Question): UploadPurpose {
  return question.purpose ?? 'lp';
}

export function withinLimits(image: UploadedImage, limits: ImageLimits): boolean {
  return (
    image.bytes <= limits.bytes && image.width <= limits.width && image.height <= limits.height
  );
}

/** LP が指す画像の名前（重なることがある） */
export function lpFiles(lp: Lp): string[] {
  const files = lp.background.type === 'image' ? [lp.background.file] : [];
  for (const block of lp.blocks) {
    if (block.type === 'image' || block.type === 'logo') files.push(block.file);
    if (block.type === 'photos') files.push(...block.photos.map((p) => p.file));
    if (block.type === 'logos') files.push(...block.logos.map((l) => l.file));
    if (block.type === 'compare') files.push(block.before, block.after);
    if (block.type === 'lineup') {
      files.push(...block.entries.map(({ file }) => file).filter((file) => file !== ''));
    }
  }
  return files;
}

/** 物・部品を押すと出る説明の写真の名前（docs/specs/info-photo.md。重なることがある） */
export function infoPhotos(items: { info?: Info | null }[]): string[] {
  return items.flatMap(({ info }) => (info?.photo ? [info.photo] : []));
}

/** 設定が指すアップロードした画像の名前（重ねない。用意した景色は入れない）。書き出すページのフォルダにはこれだけを入れる */
export function imageFiles(config: Ar360Config): string[] {
  const background = config.background.type === 'image' ? [config.background.file] : [];
  return [...new Set([...background, ...lpFiles(config.lp), ...infoPhotos(config.objects)])];
}

/** 設定が指す画像がアップロード済みで、用途の上限に収まっているかを確かめ、Claude に返す誤りの文を並べる */
export function checkImages(config: Ar360Config, uploads: UploadedImage[]): string[] {
  const find = (file: string) => uploads.find((u) => u.file === file);
  const errors: string[] = [];
  if (config.background.type === 'image' && find(config.background.file) === undefined) {
    errors.push(`背景の画像 ${config.background.file} はアップロードされていません`);
  }
  errors.push(
    ...smallImageErrors(lpFiles(config.lp), uploads, 'LP の画像'),
    ...smallImageErrors(infoPhotos(config.objects), uploads, '説明の写真'),
  );
  return errors;
}

/**
 * LP の上限（5 MB・4096×4096）で使う画像が、アップロード済みで上限に収まっているかを確かめる。
 * what は誤りの文の頭に付ける呼び名（例「LP の画像」）
 */
export function smallImageErrors(
  files: string[],
  uploads: UploadedImage[],
  what: string,
): string[] {
  const errors: string[] = [];
  for (const file of new Set(files)) {
    const image = uploads.find((u) => u.file === file);
    if (image === undefined) {
      errors.push(`${what} ${file} はアップロードされていません`);
    } else if (!withinLimits(image, LP_IMAGE_LIMITS)) {
      const size = `${image.width}×${image.height}・${(image.bytes / MB).toFixed(1)} MB`;
      errors.push(
        `${what} ${file} は 5 MB 以下・4096×4096 画素以下にしてください（この画像は ${size}）`,
      );
    }
  }
  return errors;
}
