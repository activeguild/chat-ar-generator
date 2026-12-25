import { canOpenOnPhone } from './open-on-phone.js';

// 書き出すときに作るファイルで runtime/ には無いので、名前を変数で渡す（open-on-phone.js と同じ）
const QR_SCRIPT = './qrcode.js';
// SNS・広告・メール配信のアプリが、開いた人やリンクを見分けるために ? の後ろに足す項目（docs/specs/photo-qr.md の決定 9）
const TRACKING =
  /^(utm_.*|gad_.*|fbclid|mibextid|igsh|igshid|gclid|gbraid|wbraid|dclid|srsltid|yclid|ldtag_cl|ttclid|twclid|msclkid|li_fat_id|sccid|mc_eid|mc_cid|_hsenc|_hsmi|_ga|_gl)$/i;

/**
 * 見分けるための項目を除いた URL。写真は広まるので、撮った人の分を残さない。
 * searchParams で消すと、残す項目の書き方まで変わる（%20 が + になる、?a が ?a= になるなど）ので、文字列のまま除く
 */
function sharedUrl(url) {
  // 名前は %5F のように書かれていることがあるので、見分けるときだけ元の文字に戻す
  const isTracking = (item) =>
    [...new URLSearchParams(item).keys()].some((name) => TRACKING.test(name));
  const items = url.search.slice(1).split('&');
  const shared = new URL(url);
  shared.search = items.filter((item) => !isTracking(item)).join('&');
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
