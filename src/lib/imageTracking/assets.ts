import { infoPhotos, lpFiles, smallImageErrors } from '../ar360/images';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import type { ImageTrackingConfig } from './config';
import { guideFile, luminanceFile } from './target';

function partImages(config: ImageTrackingConfig): string[] {
  const photos = infoPhotos(config.parts.map((part) => ('info' in part ? part : {})));
  const files = config.parts.flatMap((part) => {
    if (part.type === 'image') return [part.file];
    if (part.type === 'slides') return part.files;
    if (part.type === 'card') return part.file === undefined ? [] : [part.file];
    if (part.type === 'character' && part.media === 'image') return [part.file];
    return [];
  });
  return [...files, ...photos];
}

function mediaFiles(config: ImageTrackingConfig, kind: UploadedMedia['kind']): string[] {
  return config.parts.flatMap((part) => {
    if (part.type === 'video') return kind === 'video' ? [part.file] : [];
    if (part.type === 'narration') return kind === 'audio' ? [part.file] : [];
    if (part.type !== 'character') return [];
    if (part.media === 'greenScreen') return kind === 'video' ? [part.file] : [];
    return kind === 'audio' && part.voice !== undefined ? [part.voice] : [];
  });
}

/** 生成ページのフォルダに入れる、アップロード（とそこから作った画像）の名前（重ねない） */
export function imageTrackingFiles(config: ImageTrackingConfig): string[] {
  const { file } = config.target;
  return [
    ...new Set([
      file,
      luminanceFile(file),
      guideFile(file),
      ...lpFiles(config.lp),
      ...partImages(config),
      ...mediaFiles(config, 'video'),
      ...mediaFiles(config, 'audio'),
    ]),
  ];
}

const MEDIA_NAMES = { video: '動画', audio: '声' } as const;

/**
 * 部品と LP が指すアップロード（画像・動画・声）がそろっていて、用途に合っているかを確かめる。
 * かざす画像は確かめない（編集画面ではかざす画像を変えないため、checkImageTrackingAssets で確かめる）
 */
export function partAssetErrors(
  config: ImageTrackingConfig,
  uploads: UploadedImage[],
  media: UploadedMedia[],
): string[] {
  const errors = smallImageErrors(
    [...lpFiles(config.lp), ...partImages(config)],
    uploads,
    '部品・LP の画像',
  );
  for (const kind of ['video', 'audio'] as const) {
    for (const name of new Set(mediaFiles(config, kind))) {
      if (!media.some((m) => m.file === name && m.kind === kind)) {
        errors.push(`${MEDIA_NAMES[kind]} ${name} はアップロードされていません`);
      }
    }
  }
  return errors;
}

/** 設定が指すアップロードがそろっていて、用途に合っているかを確かめ、Claude に返す誤りの文を並べる */
export function checkImageTrackingAssets(
  config: ImageTrackingConfig,
  uploads: UploadedImage[],
  media: UploadedMedia[],
): string[] {
  const errors: string[] = [];
  const { file } = config.target;
  const target = uploads.find((u) => u.file === file);
  if (target === undefined) {
    errors.push(`かざす画像 ${file} はアップロードされていません`);
  } else if (target.target === undefined) {
    // 認識用のデータは、かざす画像のカードで受け取ったときにだけ作っている
    errors.push(
      `${file} はかざす画像のカードでアップロードした画像ではありません。かざす画像のカード（purpose: target）でアップロードしてもらってください`,
    );
  }
  return [...errors, ...partAssetErrors(config, uploads, media)];
}

/** 設定が指すかざす画像のアップロード。checkImageTrackingAssets を通した設定で呼ぶので、無いのは呼び出し側の誤り */
export function targetUpload(config: ImageTrackingConfig, uploads: UploadedImage[]): UploadedImage {
  const target = uploads.find((u) => u.file === config.target.file);
  if (target === undefined) throw new Error(`かざす画像 ${config.target.file} がありません`);
  return target;
}
