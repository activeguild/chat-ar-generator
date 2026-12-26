import { type HowTo, INFO_STEP, pickUpStep, SCRATCH_STEP } from '../ar/howTo';
import { loadGuard } from '../ar/loadGuard';
import { lpTheme } from '../ar/theme';
import { ambientSoundWord } from '../ar360/config';
import { escapeHtml } from '../ar360/escapeHtml';
import {
  dock,
  editorState,
  embedJson,
  modulePreloads,
  type PageEditor,
  pageLp,
  pageSources,
  renderLp,
  SOUND_TOOL,
} from '../ar360/page';
import type { GizmoMode } from '../ar360/sceneEditorPage';
import {
  canPickUp,
  hasPartInfo,
  hasScratch,
  type ImageTrackingConfig,
  playsPartAmbientSound,
  playsPartTapSound,
} from './config';
import { guideFile } from './target';

/** LP の「使い方」の部品に出すもの。傾きセンサーは使わないので、カメラの許可だけを案内する */
function howTo(config: ImageTrackingConfig): HowTo {
  const explains = hasPartInfo(config);
  const steps: HowTo['steps'] = [
    { icon: 'allow', title: '「許可」を選ぶ', detail: 'カメラを使うために要ります' },
    { icon: 'scan', title: 'カメラを画像に向ける', detail: '画像の上に AR が現れます' },
  ];
  if (hasScratch(config)) steps.push(SCRATCH_STEP);
  if (config.features.pickUp && config.parts.some(canPickUp)) steps.push(pickUpStep(explains));
  if (explains) steps.push(INFO_STEP);
  const canMute = config.ui.sound === 'none' ? '' : '（「音あり」を押すと消せます）';
  const more = [
    ...(playsPartAmbientSound(config.features)
      ? [
          `画像が見えている間、${ambientSoundWord(config.features.ambientSound)}が流れます${canMute}。`,
        ]
      : []),
    ...(playsPartTapSound(config.features) ? [`画面を押すと音が鳴ります${canMute}。`] : []),
  ];
  return { heading: '使い方', steps, moreHeading: '音について', more };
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
  // distance が null なら、遠さは自分で決めていない（ビューの大きさから決める）
  orbit: { azimuth: number; elevation: number; distance: number | null } | null;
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
  'ambient-sound.js',
  'ambient.js',
  'come-back.js',
  'context-lost.js',
  'firework-shapes.js',
  'found-light.js',
  'hand-fingers.js',
  'lp-compare.js',
  'lp-countdown.js',
  'lp-scroll-in.js',
  'lp-share.js',
  'lp-start-button.js',
  'open-on-phone.js',
  'part-appear.js',
  'part-info.js',
  'part-scratch.js',
  'part-shadow.js',
  'pick-up.js',
  'press-sound.js',
  'scene-sound.js',
  'scratch-surface.js',
  'shapes.js',
  'share-url.js',
  'spark-points.js',
  'start-trouble.js',
  'start-wait.js',
  'tap-sound.js',
  'wake-lock.js',
];

/** 画像トラッキングの生成ページ（index.html）。ランタイム・エンジン・three.js は同じフォルダから読む */
export function renderImageTrackingPage(
  config: ImageTrackingConfig,
  editor?: PageEditor | PartsEditor,
): string {
  const { lp, target } = config;
  const at = (slot: 'top' | 'bottom') =>
    config.ui.sound === slot ? `  ${dock([SOUND_TOOL]).join('')}\n` : '';
  const runtimeConfig =
    editor === undefined ? config : { ...config, editor: runtimeEditor(editor) };
  const { base, code } = pageSources(editor);
  // 編集の操作の部品（TransformControls）は three を名前で読むので、ランタイムと同じ three.module.js を指す
  const importMap =
    editor?.mode === 'parts'
      ? `<script type="importmap">${embedJson({ imports: { three: `${code}three.module.js` } })}</script>\n`
      : '';
  const blurFile = lp.background.type === 'blurredPanorama' ? target.file : undefined;

  const theme = lpTheme(lp);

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
<body class="image-tracking ${theme.classes}" style="${theme.style}">
<canvas id="xr"></canvas>
<canvas id="gl"></canvas>

<div class="hud hud-top">
${at('top')}</div>
<div class="hud hud-bottom">
  <div class="note" id="note" role="status"></div>
${at('bottom')}</div>

<div id="startWait" class="sound-${config.ui.sound}" role="status"></div>

<div id="guide" class="sound-${config.ui.sound}" hidden>
  <div class="aim-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <div class="aim-panel">
  <div class="aim-what"><img src="./${guideFile(target.file)}" alt="かざす画像"><p><span>この画像を、枠の中に</span><span>大きく映してください</span></p></div>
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
</div>

${renderLp(pageLp(lp, editor), howTo(config), blurFile)}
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
