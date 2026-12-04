import type { Ar360Config } from './config';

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

function howToText(features: Ar360Config['features']): string {
  const parts = ['カメラと傾きセンサーの許可を求められたら「許可」を選んでください。'];
  if (features.findGame) {
    parts.push('画面中央の照準で見つめ続けるか、タップすると「見つけた」になります。');
  }
  parts.push(
    features.walking
      ? 'パソコンや、センサーが使えない環境ではドラッグで見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。'
      : 'パソコンや、センサーが使えない環境ではドラッグで見回せます。',
  );
  return parts.join('');
}

/** 360 度 AR の生成ページ（index.html）。ランタイムと three.js は同じフォルダから読む */
export function renderAr360Page(config: Ar360Config): string {
  const { features } = config;
  const total = config.objects.length;
  const title = escapeHtml(config.title);
  const useAudio = features.spatialAudio || features.fireworks;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<link rel="stylesheet" href="./ar360.css">
</head>
<body>
<div id="bg"></div>
<video id="cam" playsinline muted autoplay></video>
<canvas id="gl"></canvas>

<div class="hud">
  <canvas id="tape" aria-label="向きの目盛り"></canvas>
${features.findGame ? `  <div class="count" id="count">見つけた 0 / ${total}</div>\n` : ''}</div>

<div class="bar">
  <div class="note" id="note" role="status"></div>
  <div class="row">
    <div class="seg" role="group" aria-label="背景の切り替え">
      <button id="mCam" type="button" aria-pressed="true">カメラ</button>
      <button id="mPano" type="button" aria-pressed="false">360度画像</button>
    </div>
${useAudio ? '    <button id="snd" type="button" aria-pressed="true">音あり</button>\n' : ''}  </div>
  <button id="reset" type="button">中央に戻って正面をそろえる</button>
</div>

<div id="reticle" aria-hidden="true"${features.findGame ? '' : ' hidden'}><svg viewBox="0 0 48 48" width="52" height="52">
  <circle class="track" cx="24" cy="24" r="16"/><circle class="prog" id="prog" cx="24" cy="24" r="16"/><circle class="dot" cx="24" cy="24" r="2.5"/>
</svg></div>
${features.findGame ? `<div id="done"><span>${total}つ全部見つけました</span></div>\n` : ''}
<div id="start">
  <div class="intro">
    <h1>${title}</h1>
${config.description ? `    <p class="lead">${escapeHtml(config.description)}</p>\n` : ''}    <p class="small">${howToText(features)}</p>
    <button id="go" type="button" disabled>カメラとセンサーを使って始める</button>
  </div>
</div>

<script type="application/json" id="ar-config">${embedJson(config)}</script>
<script type="module">
import * as THREE from './three.module.js';
import { startAr360 } from './ar360.js';
startAr360(THREE, JSON.parse(document.getElementById('ar-config').textContent));
</script>
</body>
</html>
`;
}
