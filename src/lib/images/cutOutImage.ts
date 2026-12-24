import { loadPicture } from '../publish/printPoster';
import { type CutOutResult, cutOut } from './cutOut';
import { encode } from './fitImage';

/** 透明にできないときの文（docs/specs/image-cutout.md の R7） */
export const CUT_OUT_MESSAGES: Record<Exclude<CutOutResult, 'done'> | 'failed', string> = {
  clear: 'この画像の背景は、すでに透明です',
  mixed: '背景が 1 色の画像ではないため、透明にできません',
  empty: '画像の全体が同じ色のため、透明にできません',
  failed: '画像の背景を透明にできませんでした。もう一度お試しください',
};

/**
 * src の画像の背景を透明にした PNG を作る。all なら、絵に囲まれた所も透明にする。
 * 作れないときは、画面に出す文（CUT_OUT_MESSAGES）を持つ Error を投げる
 */
export async function cutOutImage(src: string, all: boolean): Promise<File> {
  const made = await make(src, all).catch((cause: unknown) => {
    console.error(cause);
    return 'failed' as const;
  });
  if (typeof made === 'string') throw new Error(CUT_OUT_MESSAGES[made]);
  return new File([made], 'cutout.png', { type: made.type });
}

async function make(src: string, all: boolean): Promise<Blob | Exclude<CutOutResult, 'done'>> {
  const image = await loadPicture(src);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('canvas の 2D を使えません');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const result = cutOut(pixels.data, canvas.width, canvas.height, {
    all,
    // サーバーは中身で見分けた種類の拡張子を付ける
    jpeg: src.endsWith('.jpg'),
  });
  if (result !== 'done') return result;
  context.putImageData(pixels, 0, 0);
  return encode(canvas, 'image/png');
}
