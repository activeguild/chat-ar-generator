import QRCode from 'qrcode';
import { drawPhotoPaper } from '../../../runtime/photo-paper.js';
import { type Ar360Config, showsPhoto } from './config';

/** 見本の写真の部分の大きさ（画素）。画面には 3 分の 1 ほどで出す */
export const SAMPLE_SIZE = { width: 540, height: 720 };
/** 360 度画像の上下 180 度のうち、写真に写す割合。スマホのカメラで正面を見たときに近い範囲にする */
const FRONT = 0.4;
const EMPTY = '#dddddd';
/** 見本の QR コードの URL。公開した先の URL はまだ分からないので、よくある長さの例にする */
const SAMPLE_URL = 'https://example.com/ar/spring-festival/';

/** 撮影ボタンの写真に、枠・文字・日付・QR コードのどれかが付くか */
export function decoratesPhoto({ ui }: Ar360Config): boolean {
  const { photo, photoCaption = '', photoDate = false, photoQr = false, photoFrame = 'none' } = ui;
  const added = photoCaption.trim() !== '' || photoDate || photoQr || photoFrame !== 'none';
  return showsPhoto(photo) && added;
}

/** 360 度画像の正面（画像の中央から右へ turn 度の所）を、見本の写真の比で切り抜く */
export function cropFront(image: HTMLImageElement, turn = 0): HTMLCanvasElement {
  const { width, height } = SAMPLE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const h = image.naturalHeight * FRONT;
  const w = (h * width) / height;
  const W = image.naturalWidth;
  const x = ((0.5 + turn / 360) * W - w / 2 + W) % W;
  const y = (image.naturalHeight - h) / 2;
  const g = canvas.getContext('2d');
  g?.drawImage(image, x, y, w, h, 0, 0, width, height);
  // 画像の右の端をまたぐ所は、左の端の続きを描く
  if (x + w > W) g?.drawImage(image, x - W, y, w, h, 0, 0, width, height);
  return canvas;
}

/** 撮った写真の見本を描く。picture が無い（読み込み中・読めない）ときは、写真の部分を 1 色にする */
export function drawPhotoSample(
  canvas: HTMLCanvasElement,
  { ui, lp }: Pick<Ar360Config, 'ui' | 'lp'>,
  picture: HTMLCanvasElement | null,
  takenAt: Date,
) {
  const g = canvas.getContext('2d');
  if (g === null) return;
  const { width, height } = SAMPLE_SIZE;
  const family = getComputedStyle(canvas).fontFamily;
  const qr = ui.photoQr ? QRCode.create(SAMPLE_URL, { errorCorrectionLevel: 'L' }).modules : null;
  const { x, y } = drawPhotoPaper(canvas, width, height, { ui, lp, takenAt, family, qr });
  g.fillStyle = EMPTY;
  g.fillRect(x, y, width, height);
  if (picture !== null) g.drawImage(picture, x, y);
}
