import { type ImageColors, imageColors } from './imageColors';

/** 色を数える絵の長い辺。1% の面積を数えるには十分で、大きな画像でもすぐ終わる */
const SIZE = 200;

/**
 * 画像の主な色を、ブラウザで読み取る（docs/specs/image-colors.md・editor-logo-colors.md）。
 * 読めないときは null。色は手がかりなので、失敗しても投げない
 */
export async function readImageColors(file: Blob): Promise<ImageColors | null> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      return read(bitmap);
    } finally {
      bitmap.close();
    }
  } catch (error) {
    console.error(error);
    return null;
  }
}

function read(bitmap: ImageBitmap): ImageColors | null {
  const scale = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('canvas の 2D を使えません');
  // なめらかに縮めると、隣り合う色が混ざって画像に無い色ができる
  context.imageSmoothingEnabled = false;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return imageColors(data, canvas.width, canvas.height);
}
