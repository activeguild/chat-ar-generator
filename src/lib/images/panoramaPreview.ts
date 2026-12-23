import { PREVIEW_LIMITS } from '../ar360/images';

/** これより大きい画像だけ、粗い画像を作る（小さい画像は、元の画像がすぐ届く） */
export const PREVIEW_FROM_BYTES = 300 * 1024;
const QUALITY = 0.7;

/**
 * 360 度背景に使う画像を縮めた粗い画像（JPEG）を、ブラウザで作る（docs/specs/scene-fast-preview.md）。
 * 要らない・作れないときは null。無くても AR は動くので、失敗しても投げない
 */
export async function makePanoramaPreview(file: File): Promise<Blob | null> {
  if (file.size <= PREVIEW_FROM_BYTES) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      return await shrink(bitmap);
    } finally {
      // 8192×4096 画素で 130MB ほど使うので、回収を待たずに手放す
      bitmap.close();
    }
  } catch (error) {
    console.error(error);
    return null;
  }
}

function shrink(bitmap: ImageBitmap): Promise<Blob> {
  const scale = Math.min(1, PREVIEW_LIMITS.width / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('canvas の 2D を使えません');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    const done = (blob: Blob | null) =>
      blob === null ? reject(new Error('粗い画像を JPEG にできません')) : resolve(blob);
    canvas.toBlob(done, 'image/jpeg', QUALITY);
  });
}
