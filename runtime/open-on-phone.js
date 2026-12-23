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

function button(text, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = text;
  el.addEventListener('click', onClick);
  // 開閉でフォーカスがもう一方のボタンに移るので、Enter を押したままだと開閉をくり返す
  el.addEventListener('keydown', (e) => {
    if (e.repeat && e.key === 'Enter') e.preventDefault();
  });
  return el;
}

/**
 * かざす画像を画面いっぱいに出す画面を作り、開く関数を返す（docs/specs/lp-target-on-pc.md）。
 * 元の画像は大きいので、開くまで読み込まない
 */
function targetScreen(target, qr) {
  const dialog = document.createElement('dialog');
  dialog.className = 'target-screen';
  dialog.setAttribute('aria-label', 'かざす画像');
  const steps = document.createElement('ol');
  for (const text of [
    'スマホのカメラで QR コードを読み取る',
    'スマホで AR を始めて、画像にかざす',
  ]) {
    const step = document.createElement('li');
    step.textContent = text;
    steps.append(step);
  }
  const side = document.createElement('div');
  side.className = 'target-side';
  side.append(
    qr.cloneNode(true),
    steps,
    line('target-short', 'スマホで AR を始めて、この画像にかざしてください'),
    button('閉じる', () => dialog.close()),
  );
  const status = line('target-status', '');
  status.setAttribute('role', 'status');
  const view = document.createElement('div');
  view.className = 'target-view';
  view.append(status);
  dialog.append(side, view);
  // LP は体験が始まると消えるので、その外に置く
  document.body.append(dialog);
  return () => {
    view.querySelector('img')?.remove();
    status.textContent = '画像を読み込んでいます…';
    const img = new Image();
    img.alt = 'かざす画像';
    // 開き直した後に届いた、前の画像の知らせは無視する
    img.addEventListener('load', () => {
      if (img.isConnected) status.textContent = '';
    });
    img.addEventListener('error', () => {
      if (!img.isConnected) return;
      img.remove();
      status.textContent = '画像を読み込めませんでした。閉じて、もう一度お試しください';
    });
    img.src = target;
    view.append(img);
    dialog.showModal();
  };
}

/**
 * PC で開いた人に、スマホで開くための QR コードを LP に出す（docs/specs/lp-open-on-phone.md）。
 * 360 度・画像トラッキングのどちらの生成ページも呼ぶ。target は、PC の画面にも出せるようにするかざす画像の場所
 * @param {{ target?: string, url?: URL, load?: () => Promise<any> }} [options]
 */
export async function startOpenOnPhone({
  target,
  url = new URL(window.location.href),
  load = () => import(QR_SCRIPT),
} = {}) {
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
  let openTarget = () => {};
  if (target !== undefined) {
    text.append(
      line('lp-phone-text lp-phone-target', 'かざす画像が手元に無くても、この画面に出して試せます'),
      button('かざす画像を出す', () => openTarget()),
    );
  }
  const card = document.createElement('div');
  card.className = 'lp-phone';
  card.append(qr, text);
  // 開始ボタンが押せるようになるより前に、見えないまま場所を取る（後から足すと、押そうとしたボタンが動く）
  document.querySelector('#start .intro').append(card);
  try {
    const { default: QRCode } = await load();
    const { modules } = QRCode.create(url.href, { errorCorrectionLevel: 'L' });
    const drawn = drawQr(modules);
    qr.append(drawn);
    if (target !== undefined) openTarget = targetScreen(target, drawn);
    card.classList.add('lp-phone-ready');
  } catch (err) {
    // 無くても体験はできるので、LP はそのまま使えるようにする。枠を消すと、押せるようになった開始ボタンが動くので、
    // 見えないまま残す
    console.warn(err);
  }
}
