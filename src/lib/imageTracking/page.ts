import {
  editorState,
  embedJson,
  escapeHtml,
  type PageEditor,
  pageSources,
  renderLp,
} from '../ar360/page';
import type { ImageTrackingConfig } from './config';
import { guideFile } from './target';

/** LP の「使い方」の部品に出す文。傾きセンサーは使わないので、カメラの許可だけを案内する */
export const IMAGE_TRACKING_HOW_TO =
  'カメラの許可を求められたら「許可」を選んでください。カメラをかざす画像に向けると、画像の上に AR が現れます。';

/** 画像トラッキングの生成ページ（index.html）。ランタイム・エンジン・three.js は同じフォルダから読む */
export function renderImageTrackingPage(config: ImageTrackingConfig, editor?: PageEditor): string {
  const { lp, target } = config;
  const sound = '<button id="snd" type="button" aria-pressed="true">音あり</button>';
  const at = (slot: 'top' | 'bottom') => (config.ui.sound === slot ? `  ${sound}\n` : '');
  const runtimeConfig = editor === undefined ? config : { ...config, editor: editorState(editor) };
  const { base, code } = pageSources(editor);
  const blurFile = lp.background.type === 'blurredPanorama' ? target.file : undefined;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${base}<title>${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(config.description)}">
<link rel="stylesheet" href="${code}ar360.css">
<link rel="stylesheet" href="${code}image-tracking.css">
</head>
<body class="image-tracking">
<canvas id="xr"></canvas>
<canvas id="gl"></canvas>

<div class="hud hud-top">
${at('top')}</div>
<div class="hud hud-bottom">
  <div class="note" id="note" role="status"></div>
${at('bottom')}</div>

<div id="guide" hidden>
  <img src="./${guideFile(target.file)}" alt="">
  <p>画像にかざしてください</p>
</div>

${renderLp(lp, IMAGE_TRACKING_HOW_TO, blurFile)}
<script type="application/json" id="ar-config">${embedJson(runtimeConfig)}</script>
<script type="module">
import * as THREE from '${code}three.module.js';
import { startImageTracking } from '${code}image-tracking.js';
startImageTracking(THREE, JSON.parse(document.getElementById('ar-config').textContent));
</script>
</body>
</html>
`;
}
