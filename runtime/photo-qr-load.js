import { canOpenOnPhone } from './open-on-phone.js';

// 書き出すときに作るファイルで runtime/ には無いので、名前を変数で渡す（open-on-phone.js と同じ）
const QR_SCRIPT = './qrcode.js';

/**
 * 写真に入れる、いま開いているページの QR コードのマスを作る（docs/specs/photo-qr.md）。
 * スマホで開けない URL のとき・作れないときは null（写真は QR コードなしで撮れるようにする）
 * @param {{ url?: URL, load?: () => Promise<any> }} [options]
 */
export async function loadPhotoQr({
  url = new URL(window.location.href),
  load = () => import(QR_SCRIPT),
} = {}) {
  if (!canOpenOnPhone(url)) return null;
  try {
    const { default: QRCode } = await load();
    return QRCode.create(url.href, { errorCorrectionLevel: 'L' }).modules;
  } catch (err) {
    console.warn(err);
    return null;
  }
}
