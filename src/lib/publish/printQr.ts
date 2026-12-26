import QRCode from 'qrcode';
import { BLACK, cellsAroundLogo, drawQr, loadPicture, paintPng, QUIET_ZONE } from './printPoster';
import { drawLogo, logoGround, type QrLogo, WHITE } from './qrLogo';

const MAX_URL_LENGTH = 300;
const MIN_PNG_SIZE = 1200;

const NOT_HTTPS = 'https:// で始まる URL を入れてください';

export type PublicUrl =
  { ok: true; url: string; localOnly: boolean } | { ok: false; message: string };

const PRIVATE_IPV4 = /^(10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168)\.[\d.]+$/;

/** 同じネットワークの中でしか開けないと見られる名前か。IPv6 の直接指定もドットが無いので当てはまる */
function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/\.$/, '');
  return !host.includes('.') || /\.(local|localhost)$/.test(host) || PRIVATE_IPV4.test(host);
}

/** URL の使い道で変わる、断る文。viewers は URL が見える人、shorten は長すぎるときの直し方 */
const PURPOSES = {
  qr: { viewers: 'QR コードを読み取った人', shorten: '短い URL を入れてください' },
  embed: {
    viewers: 'サイトを見た人',
    // iframe の許可は転送先に引き継がれないので、短縮 URL を促さない
    shorten:
      '置き場所のフォルダの名前などを短くしてください（短縮 URL では、カメラとセンサーを使えません）',
  },
  announce: { viewers: '告知を見た人', shorten: '短い URL を入れてください' },
  card: {
    viewers: 'リンクを受け取った人',
    // 画像の URL は入れた URL のフォルダの下に作るので、短縮 URL では読めない
    shorten:
      '置き場所のフォルダの名前などを短くしてください（短縮 URL では、カードの画像が出ません）',
  },
};

/** 入力を、QR コード・埋め込むコード・カード・告知の文に入れてよい URL にする。だめなら理由を返す */
export function parsePublicUrl(input: string, purpose: keyof typeof PURPOSES = 'qr'): PublicUrl {
  const { viewers, shorten } = PURPOSES[purpose];
  const text = input.trim();
  const url = URL.canParse(text) ? new URL(text) : null;
  if (url === null) return { ok: false, message: NOT_HTTPS };
  if (url.username !== '' || url.password !== '') {
    return {
      ok: false,
      message: `URL からユーザー名とパスワードを外してください。${viewers}に見えてしまいます`,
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
      message: `URL が長すぎます（${MAX_URL_LENGTH} 文字まで）。${shorten}`,
    };
  }
  return { ok: true, url: url.href, localOnly: isLocalHost(url.hostname) };
}

/** 印刷用の QR コード。どちらも、そのまま保存できる data URL */
export type PrintQrImages = { png: string; svg: string };

type Cells = Pick<QRCode.BitMatrix, 'size' | 'data'>;

/** 横に続く黒いマスを 1 つの四角にまとめた path */
function darkCells({ size, data }: Cells): string {
  let path = '';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const start = x;
      while (x < size && data[y * size + x]) x += 1;
      const run = x - start;
      if (run > 0) path += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
    }
  }
  return path;
}

// qrcode の SVG はマスを線（stroke）で描く。線の太さを保ったまま拡大するデザインソフトで縞になるので、塗りの四角で作る
function toSvg(modules: Cells, picture = ''): string {
  const size = modules.size + QUIET_ZONE * 2;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MIN_PNG_SIZE}" height="${MIN_PNG_SIZE}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`,
    `<path fill="#ffffff" d="M0 0h${size}v${size}H0z"/>`,
    `<path fill="#000000" d="${darkCells(modules)}"/>`,
    picture,
    '</svg>',
  ].join('');
}

const LOGO_SAMPLE_SIZE = 64;

/** ロゴを読み、下に敷く色を決める。読めないときは reject する */
export async function loadQrLogo(
  projectId: string,
  file: string,
  buttonColor: string,
): Promise<QrLogo> {
  const image = await loadPicture(`/ar/${projectId}/${file}`);
  const canvas = document.createElement('canvas');
  canvas.width = LOGO_SAMPLE_SIZE;
  canvas.height = LOGO_SAMPLE_SIZE;
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('キャンバスを使えません');
  g.fillStyle = WHITE;
  g.fillRect(0, 0, LOGO_SAMPLE_SIZE, LOGO_SAMPLE_SIZE);
  g.drawImage(image, 0, 0, LOGO_SAMPLE_SIZE, LOGO_SAMPLE_SIZE);
  const { data } = g.getImageData(0, 0, LOGO_SAMPLE_SIZE, LOGO_SAMPLE_SIZE);
  return { file, image, ground: logoGround(data, buttonColor) };
}

/** SVG に入れるロゴの絵の、1 マスの px。大きなポスターに拡大しても粗く見えない大きさ */
const SVG_LOGO_CELL = 60;

const toDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** 1 マスが整数の px になる、PNG の 1 マスの大きさ */
const pngCell = (cells: number) => Math.ceil(MIN_PNG_SIZE / cells);

function createLogoQr(url: string, logo: QrLogo): PrintQrImages {
  const { size, data, hole } = cellsAroundLogo(url, logo);
  const side = (size + QUIET_ZONE * 2) * pngCell(size + QUIET_ZONE * 2);
  const png = paintPng(side, side, (g) => {
    g.fillStyle = BLACK;
    drawQr(g, url, { centerX: side / 2, centerY: side / 2, size: side }, logo);
  });
  const { x, y, width, height } = hole;
  const picture = paintPng(width * SVG_LOGO_CELL, height * SVG_LOGO_CELL, (g) =>
    drawLogo(g, logo, hole, { left: 0, top: 0, cell: SVG_LOGO_CELL }),
  );
  // デザインソフトには、xlink の付かない href を読めないものがある
  const image = `<image xmlns:xlink="http://www.w3.org/1999/xlink" x="${x + QUIET_ZONE}" y="${y + QUIET_ZONE}" width="${width}" height="${height}" xlink:href="${picture}"/>`;
  return { png, svg: toDataUrl(toSvg({ size, data }, image)) };
}

export async function createPrintQr(
  url: string,
  logo: QrLogo | null = null,
): Promise<PrintQrImages> {
  if (logo !== null) return createLogoQr(url, logo);
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  // width で指定すると 1 マスが整数の px にならず、マスの幅がそろわない
  const scale = pngCell(modules.size + QUIET_ZONE * 2);
  const options = { errorCorrectionLevel: 'M', margin: QUIET_ZONE, scale } as const;
  return { png: await QRCode.toDataURL(url, options), svg: toDataUrl(toSvg(modules)) };
}
