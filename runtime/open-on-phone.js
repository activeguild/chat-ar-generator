// QR コードの規格が求める余白（マスの数）
const QUIET_ZONE = 4;
// 画面に出す大きさの上限（px）。ar360.css の .lp-phone-qr と同じ値。右下の隅に収まり、MAX_URL_LENGTH の URL（余白込みで 61 マス）でも 1 マスが 3px になる
const MAX_SIZE = 183;
// これより長いとマスが増え、1 マスが 3px を割って読み取りにくい
const MAX_URL_LENGTH = 230;
// 書き出すときに作るファイル（src/lib/ar/qrScript.ts）で runtime/ には無いので、名前を変数で渡す
// （そのまま書くと、テストで読み込む Vite が解決できずに失敗する）
const QR_SCRIPT = './qrcode.js';
const SVG = 'http://www.w3.org/2000/svg';

/** スマホで開けて体験できる URL か。カメラとセンサーは HTTPS でないと使えず、localhost はスマホ自身を指す */
export function canOpenOnPhone(url) {
  const local = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/.test(url.hostname);
  return url.protocol === 'https:' && !local && url.href.length <= MAX_URL_LENGTH;
}

/** 横に続く黒いマスを 1 つの四角にまとめて描く（1 マスずつだと、間に細い線が見えることがある） */
function drawQr({ size, data }) {
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const start = x;
      while (x < size && data[y * size + x]) x++;
      const run = x - start;
      if (run > 0) path += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
    }
  }
  const all = size + QUIET_ZONE * 2;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${all} ${all}`);
  // 1 マスが整数の px でないとマスの幅がそろわず、読み取れないことがある
  svg.setAttribute('width', String(all * Math.floor(MAX_SIZE / all)));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'このページを開く QR コード');
  const cells = document.createElementNS(SVG, 'path');
  cells.setAttribute('d', path);
  svg.append(cells);
  return svg;
}

function line(className, text) {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
}

/**
 * PC で開いた人に、スマホで開くための QR コードを LP に出す（docs/specs/lp-open-on-phone.md）。
 * 360 度・画像トラッキングのどちらの生成ページも呼ぶ
 */
export async function startOpenOnPhone(
  url = new URL(window.location.href),
  load = () => import(QR_SCRIPT),
) {
  const pc = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!pc || !canOpenOnPhone(url)) return;
  const qr = document.createElement('div');
  qr.className = 'lp-phone-qr';
  const text = document.createElement('div');
  text.className = 'lp-phone-body';
  text.append(
    line('lp-phone-title', 'スマホで体験できます'),
    line('lp-phone-text', 'スマホのカメラで QR コードを読み取ると、このページが開きます'),
  );
  const card = document.createElement('div');
  card.className = 'lp-phone';
  card.append(qr, text);
  // 開始ボタンが押せるようになるより前に、見えないまま場所を取る（後から足すと、押そうとしたボタンが動く）
  document.querySelector('#start .intro').append(card);
  try {
    const { default: QRCode } = await load();
    const { modules } = QRCode.create(url.href, { errorCorrectionLevel: 'L' });
    qr.append(drawQr(modules));
    card.classList.add('lp-phone-ready');
  } catch (err) {
    // 無くても体験はできるので、LP はそのまま使えるようにする。枠を消すと、押せるようになった開始ボタンが動くので、
    // 見えないまま残す
    console.warn(err);
  }
}
