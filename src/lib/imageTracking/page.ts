import { loadGuard } from '../ar/loadGuard';
import { escapeHtml } from '../ar360/escapeHtml';
import {
  editorState,
  embedJson,
  INFO_HOW_TO,
  modulePreloads,
  type PageEditor,
  pageLp,
  pageSources,
  renderLp,
} from '../ar360/page';
import type { GizmoMode } from '../ar360/sceneEditorPage';
import { canPickUp, hasPartInfo, type ImageTrackingConfig } from './config';
import { guideFile } from './target';

/** LP の「使い方」の部品に出す文。傾きセンサーは使わないので、カメラの許可だけを案内する */
export const IMAGE_TRACKING_HOW_TO =
  'カメラの許可を求められたら「許可」を選んでください。カメラをかざす画像に向けると、画像の上に AR が現れます。';

function howToText(config: ImageTrackingConfig): string {
  const explains = hasPartInfo(config);
  const pickUp =
    config.features.pickUp && config.parts.some(canPickUp)
      ? `${explains ? '「＋」の無い' : ''}物を押すと、手に取って、なぞって回しながら見られます。`
      : '';
  return IMAGE_TRACKING_HOW_TO + pickUp + (explains ? INFO_HOW_TO : '');
}

/** 3D の編集画面の中央（机の上の部品を選んで動かす。R15）で組み立てるときの指定 */
export type PartsEditor = {
  /** 画像・動画を読む場所（例 /ar/<ID>/） */
  base: string;
  mode: 'parts';
  /** 選んでいる部品の番号 */
  selected: number | null;
  gizmo: GizmoMode;
  /** 組み直す前に見ていた視点（null なら既定の視点） */
  orbit: { azimuth: number; elevation: number; distance: number } | null;
  /** 部品を登場し終えた姿で止めて出す（false で登場から流す。R19） */
  still: boolean;
  /** 元に戻す・やり直すをした回数。ページから届く知らせに付け、戻す前のページで直した分を見分ける */
  revision: number;
};

function runtimeEditor(editor: PageEditor | PartsEditor) {
  if (editor.mode !== 'parts') return editorState(editor);
  const { base: _base, ...rest } = editor;
  return rest;
}

/** image-tracking.js と three.module.js が順に読む JavaScript */
const NESTED_SCRIPTS = [
  'three.core.js',
  'aim-guide.js',
  'ambient.js',
  'come-back.js',
  'context-lost.js',
  'firework-shapes.js',
  'lp-countdown.js',
  'lp-share.js',
  'lp-start-button.js',
  'open-on-phone.js',
  'part-appear.js',
  'part-info.js',
  'pick-up.js',
  'shapes.js',
  'spark-points.js',
  'start-trouble.js',
  'wake-lock.js',
];

/** 画像トラッキングの生成ページ（index.html）。ランタイム・エンジン・three.js は同じフォルダから読む */
export function renderImageTrackingPage(
  config: ImageTrackingConfig,
  editor?: PageEditor | PartsEditor,
): string {
  const { lp, target } = config;
  const sound = '<button id="snd" type="button" aria-pressed="true">音あり</button>';
  const at = (slot: 'top' | 'bottom') => (config.ui.sound === slot ? `  ${sound}\n` : '');
  const runtimeConfig =
    editor === undefined ? config : { ...config, editor: runtimeEditor(editor) };
  const { base, code } = pageSources(editor);
  // 編集の操作の部品（TransformControls）は three を名前で読むので、ランタイムと同じ three.module.js を指す
  const importMap =
    editor?.mode === 'parts'
      ? `<script type="importmap">${embedJson({ imports: { three: `${code}three.module.js` } })}</script>\n`
      : '';
  const blurFile = lp.background.type === 'blurredPanorama' ? target.file : undefined;

  const howTo = howToText(config);

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${base}<title>${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(config.description)}">
${editor === undefined ? loadGuard(['three.module.js', 'image-tracking.js', 'ar360.css', 'image-tracking.css', ...NESTED_SCRIPTS]) : ''}<link rel="stylesheet" href="${code}ar360.css">
<link rel="stylesheet" href="${code}image-tracking.css">
${editor === undefined ? modulePreloads(NESTED_SCRIPTS) : importMap}</head>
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
  <div role="status">
    <div id="aimTips" hidden>
      <p>見つからないときは</p>
      <ul>
        <li>画像の全体を、画面に大きく映す</li>
        <li>光の反射や影がかからない向きにする</li>
        <li>スマホを止めて、ピントを合わせる</li>
      </ul>
    </div>
  </div>
</div>

${renderLp(pageLp(lp, editor), howTo, blurFile)}
<script type="application/json" id="ar-config">${embedJson(runtimeConfig)}</script>
<script type="module" id="ar-program">
import * as THREE from '${code}three.module.js';
import { startImageTracking } from '${code}image-tracking.js';
startImageTracking(THREE, JSON.parse(document.getElementById('ar-config').textContent));
</script>
</body>
</html>
`;
}
