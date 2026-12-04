import type { Ar360Config } from './config';
import { placeObjects } from './layout';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] as string);
}

// <script> の中に置く JSON。`</script>` や `<!--` で抜け出せないよう、< を < にする
function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function howToText(config: Ar360Config): string {
  const { features } = config;
  const parts = ['カメラと傾きセンサーの許可を求められたら「許可」を選んでください。'];
  if (features.findGame) {
    // 照準を出さなくても、見つめる判定は画面の中央で働く
    const where = config.ui.reticle ? '画面中央の照準' : '画面の中央';
    parts.push(`${where}で見つめ続けるか、タップすると「見つけた」になります。`);
  }
  parts.push(
    features.walking
      ? 'パソコンや、センサーが使えない環境ではドラッグで見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。'
      : 'パソコンや、センサーが使えない環境ではドラッグで見回せます。',
  );
  return parts.join('');
}

type Ui = Ar360Config['ui'];
type Slot = 'top' | 'bottom';

// 上・下それぞれの中での並び順（設定では場所だけを選ぶ）
function uiParts(config: Ar360Config, slot: Slot): string[] {
  const { ui } = config;
  const total = config.objects.length;
  const parts: [Ui[keyof Ui], string][] = [
    [ui.compass, '<canvas id="tape" aria-label="向きの目盛り"></canvas>'],
    [ui.counter, `<div class="count" id="count">見つけた 0 / ${total}</div>`],
    [
      ui.viewToggle,
      '<div class="seg" role="group" aria-label="背景の切り替え"><button id="mCam" type="button" aria-pressed="true">カメラ</button><button id="mPano" type="button" aria-pressed="false">360度画像</button></div>',
    ],
    [ui.sound, '<button id="snd" type="button" aria-pressed="true">音あり</button>'],
    [ui.recenter, '<button id="reset" type="button">中央に戻って正面をそろえる</button>'],
  ];
  return parts.filter(([at]) => at === slot).map(([, html]) => html);
}

function lpBackground(background: Ar360Config['lp']['background']): string {
  if (background.type === 'solid') return background.color;
  if (background.type === 'gradient')
    return `linear-gradient(${background.from}, ${background.to})`;
  return '#000000';
}

/** 360 度 AR の生成ページ（index.html）。ランタイムと three.js は同じフォルダから読む */
export function renderAr360Page(config: Ar360Config): string {
  const { features, lp } = config;
  const total = config.objects.length;
  const indent = (lines: string[]) => lines.map((l) => `  ${l}\n`).join('');
  // 色は検証で #RRGGBB に限っているので、style 属性にそのまま入れてよい
  const lpStyle = [
    `--lp-bg: ${lpBackground(lp.background)}`,
    `--lp-text: ${lp.textColor}`,
    `--lp-button: ${lp.buttonColor}`,
    `--lp-button-text: ${lp.buttonTextColor}`,
  ].join('; ');
  const runtimeConfig = { ...config, placements: placeObjects(config.objects, config.layout) };

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(config.description)}">
<link rel="stylesheet" href="./ar360.css">
</head>
<body>
<div id="bg"></div>
<video id="cam" playsinline muted autoplay></video>
<canvas id="gl"></canvas>

<div class="hud hud-top">
${indent(uiParts(config, 'top'))}</div>
<div class="hud hud-bottom">
${indent(['<div class="note" id="note" role="status"></div>', ...uiParts(config, 'bottom')])}</div>

<div id="reticle" aria-hidden="true"${config.ui.reticle ? '' : ' hidden'}><svg viewBox="0 0 48 48" width="52" height="52">
  <circle class="track" cx="24" cy="24" r="16"/><circle class="prog" id="prog" cx="24" cy="24" r="16"/><circle class="dot" cx="24" cy="24" r="2.5"/>
</svg></div>
${features.findGame ? `<div id="done"><span>${total}つ全部見つけました</span></div>\n` : ''}
<div id="start" class="lp lp-${lp.layout}" style="${lpStyle}">
${lp.background.type === 'blurredPanorama' ? '  <div id="lpPano" aria-hidden="true"></div>\n' : ''}  <div class="intro">
    <h1>${escapeHtml(lp.heading)}</h1>
${lp.body ? `    <p class="lead">${escapeHtml(lp.body)}</p>\n` : ''}${lp.showHowTo ? `    <p class="small">${howToText(config)}</p>\n` : ''}    <button id="go" type="button" disabled>${escapeHtml(lp.button)}</button>
  </div>
</div>

<script type="application/json" id="ar-config">${embedJson(runtimeConfig)}</script>
<script type="module">
import * as THREE from './three.module.js';
import { startAr360 } from './ar360.js';
startAr360(THREE, JSON.parse(document.getElementById('ar-config').textContent));
</script>
</body>
</html>
`;
}
