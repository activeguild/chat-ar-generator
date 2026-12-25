import { canOpenOnPhone } from './open-on-phone.js';

// 書き出すときに作るファイルで runtime/ には無いので、名前を変数で渡す（open-on-phone.js と同じ）
const QR_SCRIPT = './qrcode.js';
// SNS・広告・メール配信のアプリが、開いた人やリンクを見分けるために URL に足す項目
const TRACKING =
  /^(utm_.+|fbclid|gclid|gbraid|wbraid|dclid|yclid|ttclid|twclid|msclkid|igsh|igshid|mc_eid|mc_cid|_ga|_gl)$/i;

/** 見分けるための項目を除いた URL。写真は広まるので、撮った人の分を残さない */
function sharedUrl(url) {
  const shared = new URL(url);
  for (const name of [...shared.searchParams.keys()]) {
    if (TRACKING.test(name)) shared.searchParams.delete(name);
  }
  return shared;
}

/**
 * 写真に入れる、いま開いているページの QR コードのマスを作る（docs/specs/photo-qr.md）。
 * スマホで開けない URL のとき・作れないときは null（写真は QR コードなしで撮れるようにする）
 * @param {{ url?: URL, load?: () => Promise<any> }} [options]
 */
export async function loadPhotoQr({
  url = new URL(window.location.href),
  load = () => import(QR_SCRIPT),
} = {}) {
  const shared = sharedUrl(url);
  if (!canOpenOnPhone(shared)) return null;
  try {
    const { default: QRCode } = await load();
    return QRCode.create(shared.href, { errorCorrectionLevel: 'L' }).modules;
  } catch (err) {
    console.warn(err);
    return null;
  }
}
