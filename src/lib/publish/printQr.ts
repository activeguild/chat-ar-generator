import QRCode from 'qrcode';

const MAX_URL_LENGTH = 300;
const MIN_PNG_SIZE = 1200;
/** QR コードの規格が求める余白（マスの数） */
const QUIET_ZONE = 4;

const NOT_HTTPS = 'https:// で始まる URL を入れてください';

export type PublicUrl =
  { ok: true; url: string; localOnly: boolean } | { ok: false; message: string };

const PRIVATE_IPV4 = /^(10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168)\.[\d.]+$/;

/** 同じネットワークの中でしか開けないと見られる名前か。IPv6 の直接指定もドットが無いので当てはまる */
function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/\.$/, '');
  return !host.includes('.') || /\.(local|localhost)$/.test(host) || PRIVATE_IPV4.test(host);
}

/** 入力を、QR コードに入れてよい URL にする。だめなら理由を返す */
export function parsePublicUrl(input: string): PublicUrl {
  const text = input.trim();
  const url = URL.canParse(text) ? new URL(text) : null;
  if (url === null) return { ok: false, message: NOT_HTTPS };
  if (url.username !== '' || url.password !== '') {
    return {
      ok: false,
      message:
        'URL からユーザー名とパスワードを外してください。QR コードを読み取った人に見えてしまいます',
    };
  }
  if (url.protocol === 'http:') {
    return {
      ok: false,
      message:
        'http:// の URL では、スマホのカメラとセンサーを使えません。https:// で始まる URL を入れてください',
    };
  }
  if (url.protocol !== 'https:') return { ok: false, message: NOT_HTTPS };
  if (url.href.length > MAX_URL_LENGTH) {
    return {
      ok: false,
      message: `URL が長すぎます（${MAX_URL_LENGTH} 文字まで）。短い URL を入れてください`,
    };
  }
  return { ok: true, url: url.href, localOnly: isLocalHost(url.hostname) };
}

/** 印刷用の QR コード。どちらも、そのまま保存できる data URL */
export type PrintQrImages = { png: string; svg: string };

export async function createPrintQr(url: string): Promise<PrintQrImages> {
  const options = { errorCorrectionLevel: 'M', margin: QUIET_ZONE } as const;
  const modules = QRCode.create(url, options).modules.size + QUIET_ZONE * 2;
  // width で指定すると 1 マスが整数の px にならず、マスの幅がそろわない
  const scale = Math.ceil(MIN_PNG_SIZE / modules);
  const [png, svg] = await Promise.all([
    QRCode.toDataURL(url, { ...options, scale }),
    QRCode.toString(url, { ...options, type: 'svg', width: MIN_PNG_SIZE }),
  ]);
  return { png, svg: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
}
