import { loadGuard } from '../ar/loadGuard';
import type { UploadedImage } from '../projects/types';
import {
  type Ar360Config,
  clearSceneOf,
  explainsObjects,
  goMotion,
  hasDecoys,
  hasFindOrder,
  hidesNames,
  type Lp,
  type LpBlock,
  lpMoves,
  picksUp,
  playsAmbientSound,
  shownLpPattern,
  showsPhoto,
} from './config';
import { placeObjects } from './layout';
import { headingMarkColor, shineColor } from './readability';
import { panoramaFile, panoramaPreviewFile, sceneFile, scenePreviewFile } from './scenes';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] as string);
}

// <script> の中に置く JSON。`</script>` や `<!--` で抜け出せないよう、< を < にする
export function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** 見つけるゲームで探す物の数（はずれは数えない。見つけるゲームが OFF の間、はずれは効かない） */
function targetCount({ features, objects }: Ar360Config): number {
  return objects.filter((o) => !(features.findGame && o.decoy === true)).length;
}

/** 押すと出る説明のある物があるときに、「使い方」に足す文（AR の種類に依らない） */
export const INFO_HOW_TO = '「＋」の付いた物を押すと、説明が出ます。';

function howToText(config: Ar360Config): string {
  const { features } = config;
  const parts = ['傾きセンサーの許可を求められたら「許可」を選んでください。'];
  if (features.findGame) {
    if (hasFindOrder(config)) parts.push('番号の順に見つけていきます。');
    // 照準を出さなくても、見つめる判定は画面の中央で働く
    const where = config.ui.reticle ? '画面中央の照準' : '画面の中央';
    // 回る物は見つめても見つからない（ar360.js の updateGaze）
    const orbiting = config.objects.filter((o) => o.orbit !== undefined).length;
    if (hasDecoys(config)) {
      // はずれがあると、見つめる判定は働かない（ar360.js の tapOnly）
      parts.push('探している物をタップすると「見つけた」になります。はずれの物も混ざっています。');
    } else if (orbiting === config.objects.length) {
      parts.push('周りを回っている物をタップすると「見つけた」になります。');
    } else {
      parts.push(`${where}で見つめ続けるか、タップすると「見つけた」になります。`);
      if (orbiting > 0) parts.push('周りを回っている物は、タップで見つけます。');
    }
    if (hidesNames(config) && config.objects.some((o) => o.label)) {
      parts.push('物の名前は、見つけると分かります。');
    }
  }
  // 説明のある物は、押すと説明が出るだけで手に取れない（ar360.js の tap）
  if (picksUp(config) && config.objects.some((o) => !o.info)) {
    const which = explainsObjects(config) ? '「＋」の無い' : '';
    parts.push(`${which}物をタップすると、手に取って、なぞって回しながら見られます。`);
  }
  if (explainsObjects(config)) parts.push(INFO_HOW_TO);
  if (playsAmbientSound(config)) {
    parts.push(
      config.ui.sound === 'none'
        ? '景色の音が流れます。'
        : '景色の音が流れます（「音あり」を押すと消せます）。',
    );
  }
  // 歩けるときの ↑・↓ は前後の移動なので、見回しには使わない（R29）
  parts.push(
    features.walking
      ? 'パソコンや、センサーが使えない環境ではドラッグ（または←・→キー）で見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。'
      : 'パソコンや、センサーが使えない環境ではドラッグ（または←・→・↑・↓キー）で見回せます。',
    '360度画像の背景では、ピンチやマウスのホイールで拡大できます。',
  );
  if (config.ui.viewToggle !== 'none') {
    parts.push('「カメラ」を押すと、カメラに映る実際の景色に切り替わります。');
  }
  return parts.join('');
}

/** 見つけた数の始めの表示。順番があれば最初に探す物も出す（ar360.js の countText・coveredLabel と同じ形） */
function firstCount(config: Ar360Config): string {
  const count = `見つけた 0 / ${targetCount(config)}`;
  if (!hasFindOrder(config)) return count;
  const label = hidesNames(config) ? '' : config.objects[0]?.label;
  return `${count}\n次は 1${label ? `. ${escapeHtml(label)}` : ''}`;
}

type Ui = Ar360Config['ui'];
type Slot = 'top' | 'bottom';

// センサー・カメラが使えないとき（R14）と、景色を読み込んでいる間の案内
const GUIDE = '<div class="note" id="note" role="status"></div>';
/** 始めた直後の、見回せることの案内（docs/specs/ar360-look-hint.md） */
const LOOK_HINT = '<div id="lookHint" role="status"></div>';

// 上・下それぞれの中での並び順（設定では場所だけを選ぶ）
function uiParts(config: Ar360Config, slot: Slot): string[] {
  const { ui } = config;
  const parts: [Ui[keyof Ui] | undefined, string][] = [
    [ui.compass, '<canvas id="tape" aria-label="向きの目盛り"></canvas>'],
    [ui.counter, `<div class="count"><span id="count">${firstCount(config)}</span></div>`],
    [
      ui.viewToggle,
      '<div class="seg" role="group" aria-label="背景の切り替え"><button id="mCam" type="button" aria-pressed="false">カメラ</button><button id="mPano" type="button" aria-pressed="true">360度画像</button></div>',
    ],
    [ui.sound, '<button id="snd" type="button" aria-pressed="true">音あり</button>'],
    [ui.recenter, '<button id="reset" type="button">中央に戻って正面をそろえる</button>'],
    [
      ui.photo,
      '<div class="shoot" role="group" aria-label="撮影"><button id="photo" type="button">撮影</button><button id="photoTimer" type="button">タイマー なし</button></div>',
    ],
  ];
  return parts.filter(([at]) => at === slot).map(([, html]) => html);
}

// タイマーの残りの秒数（docs/specs/photo-timer.md）と、撮影ボタン（R26）の写真のプレビューと、撮った瞬間に白く光る幕。ボタンを出さないときは置かない
function photoView(ui: Ui): string {
  if (!showsPhoto(ui.photo)) return '';
  // 光る幕はプレビューの上に重ねる（写真ができてプレビューを出すときに光らせる。決定 159）
  return `<div id="photoCount" role="status" aria-atomic="true"></div>
<div id="photoView" role="dialog" aria-modal="true" aria-label="撮影した写真" hidden>
  <img id="photoImg" alt="撮影した写真">
  <div class="row"><button id="photoSave" type="button">保存・共有</button><button id="photoClose" type="button">閉じる</button></div>
</div>
<div id="flash" aria-hidden="true"></div>
`;
}

// 出すコード。貼り付けた前後の空白と、濁点・アクセントの分かれた文字（か + U+3099）は、画面では気づけないまま、
// コピーした先で違うコードとして断られるので直す。全体に normalize を掛けると、互換漢字（U+FA19 など）の形が変わる
function codeToShow(code: string): string {
  return code.trim().replace(/\P{M}\p{M}+/gu, (part) => part.normalize('NFC'));
}

// 全部見つけたときの表示。クリアのメッセージ（R27）があれば「閉じる」まで出し続けるカード、無ければ 3 秒の表示
function doneView(config: Ar360Config): string {
  const count = `${targetCount(config)}つ全部見つけました`;
  const completion = config.features.completion;
  if (completion === undefined || completion.type === 'none') {
    return `<div id="done"><span>${count}</span></div>\n`;
  }
  const text =
    completion.text === '' ? '' : `\n  <p class="done-text">${escapeHtml(completion.text)}</p>`;
  const codeText = codeToShow(completion.code ?? '');
  // 読み上げでは、何をコピーするボタンかが分かるようにする。ブラウザの自動翻訳で、違うコードに変えさせない
  const code = codeText
    ? `
  <div class="done-code"><strong id="doneCode" translate="no">${escapeHtml(codeText)}</strong><button id="doneCopy" type="button" aria-label="コードをコピー">コピー</button><p id="doneCopied" role="status"></p></div>`
    : '';
  const photo = showsPhoto(config.ui.photo)
    ? '\n  <button id="donePhoto" type="button">記念写真を撮る</button>'
    : '';
  return `<div id="done" class="card" role="dialog" aria-labelledby="doneHeading" hidden><div class="done-box">
<div class="done-body">
  <p class="done-count">${count}</p>
  <h2 id="doneHeading">${escapeHtml(completion.heading)}</h2>${text}${code}
</div>
<div class="done-actions">${photo}
  <div class="row"><button id="doneReplay" type="button">もう一度遊ぶ</button><button id="doneClose" type="button">閉じる</button></div>
</div>
</div></div>
`;
}

function lpBackground(background: Lp['background']): string {
  if (background.type === 'solid') return background.color;
  if (background.type === 'gradient')
    return `linear-gradient(${background.from}, ${background.to})`;
  // 画像を敷く背景は、画像を読み込むまでの下地
  return '#000000';
}

// 画像の背景の下地。ファイル名は検証で image-<番号>.jpg / .png に限っているので、url() にそのまま入れてよい。
// blurFile があれば、ぼかす背景にその画像を敷く（無ければランタイムが 360 度の背景を描き込む）
function lpBackdrop(background: Lp['background'], blurFile?: string): string {
  if (background.type === 'blurredPanorama') {
    const style =
      blurFile === undefined ? '' : ` style="background-image: url(&quot;./${blurFile}&quot;)"`;
    return `  <div id="lpPano" aria-hidden="true"${style}></div>\n`;
  }
  if (background.type === 'image') {
    return `  <div id="lpImage" aria-hidden="true" style="background-image: url(&quot;./${background.file}&quot;); --lp-dim: ${background.dim}"></div>\n`;
  }
  return '';
}

function blockHtml(block: LpBlock, howTo: string, headingTag: 'h1' | 'h2'): string {
  switch (block.type) {
    case 'image': {
      const classes = [
        'lp-image',
        `lp-image-${block.width}`,
        ...(block.rounded ? ['lp-rounded'] : []),
      ];
      return `<img class="${classes.join(' ')}" src="./${block.file}" alt="${escapeHtml(block.alt)}">`;
    }
    case 'logo':
      return `<img class="lp-logo" src="./${block.file}" alt="${escapeHtml(block.alt)}">`;
    case 'heading':
      return `<${headingTag} class="lp-h-${block.size}">${escapeHtml(block.text)}</${headingTag}>`;
    case 'text':
      return `<p class="lead">${escapeHtml(block.text)}</p>`;
    case 'list':
      return `<ul class="lp-list">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    case 'button':
      return `<button id="go" type="button" disabled>${escapeHtml(block.text)}</button>`;
    case 'howTo':
      return `<p class="small">${howTo}</p>`;
    case 'spacer':
      return `<div class="lp-spacer lp-spacer-${block.size}" aria-hidden="true"></div>`;
    case 'note':
      return `<p class="lp-note">${escapeHtml(block.text)}</p>`;
    case 'divider':
      return '<div class="lp-divider" role="separator"></div>';
    case 'share':
      return `<div class="lp-share"><button type="button" disabled>${escapeHtml(block.text)}</button><p role="status"></p></div>`;
    case 'faq':
      return `<div class="lp-faq">${block.questions
        .map(
          ({ question, answer }) =>
            `<details><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`,
        )
        .join('')}</div>`;
    case 'overview':
      return `<dl class="lp-overview">${block.rows
        .map(
          ({ label, value }) =>
            `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
        )
        .join('')}</dl>`;
    // Safari は list-style: none の一覧を、role が無いと一覧として読み上げない
    case 'steps':
      return `<ol class="lp-steps" role="list">${block.steps
        .map(
          ({ title, detail }) =>
            `<li><div><strong>${escapeHtml(title)}</strong>${detail.trim() === '' ? '' : `<p>${escapeHtml(detail)}</p>`}</div></li>`,
        )
        .join('')}</ol>`;
    // 横に動かせる枠は、Safari では tabindex が無いとキーだけで選べない
    case 'photos':
      return `<ul class="lp-photos" role="list" tabindex="0" aria-label="写真">${block.photos
        .map(({ file, caption }, i) => {
          const plain = caption.trim() === '';
          return `<li><img src="./${file}" alt="${plain ? `写真 ${i + 1}` : ''}" loading="lazy">${plain ? '' : `<span>${escapeHtml(caption)}</span>`}</li>`;
        })
        .join('')}</ul>`;
    case 'callout':
      return `<div class="lp-callout lp-callout-${block.look}"><strong>${escapeHtml(block.title)}</strong>${block.text.trim() === '' ? '' : `<p>${escapeHtml(block.text)}</p>`}</div>`;
    // 残りの数は lp-countdown.js が入れる
    case 'countdown':
      return `<div class="lp-countdown" data-at="${escapeHtml(block.at)}+09:00" data-done="${escapeHtml(block.done)}"><p>${escapeHtml(block.label)}</p><div role="timer">${['日', '時間', '分', '秒'].map((unit) => `<span><b>-</b>${unit}</span>`).join('')}</div></div>`;
  }
}

/** 編集画面では部品を動かさない（直すたびに組み直すので、毎回消えて見える） */
export function pageLp(lp: Lp, editor: object | undefined): Lp {
  return editor === undefined ? lp : { ...lp, entrance: 'none' };
}

/**
 * 動かす部品に、上からの順番を付ける。開始ボタンはすぐ押せるように、また lp-start-button.js が場所を測るので動かさない。
 * :nth-child で数えると、開いた後に足される目印や案内で順番がずれて動き直す
 */
function withEntrance(blocks: LpBlock[], html: string[]): string[] {
  let order = 0;
  return html.map((block, i) => {
    const type = blocks[i]?.type;
    if (type === 'button' || type === 'spacer') return block;
    return block.replace(/^<\w+/, (tag) => `${tag} data-lp-enter style="--lp-order: ${order++}"`);
  });
}

/**
 * LP（#start）の HTML。howTo は「使い方」の部品に入れる文（HTML として埋め込むので、固定の文だけを渡す）、
 * blurFile は「ぼかした背景」に敷く画像
 */
export function renderLp(lp: Lp, howTo: string, blurFile?: string): string {
  const motion = goMotion(lp);
  const markColor = headingMarkColor(lp);
  // 色は検証で #RRGGBB に限っているので、style 属性にそのまま入れてよい
  const style = [
    `--lp-bg: ${lpBackground(lp.background)}`,
    `--lp-text: ${lp.textColor}`,
    `--lp-button: ${lp.buttonColor}`,
    `--lp-button-text: ${lp.buttonTextColor}`,
    ...(markColor === null ? [] : [`--lp-mark: ${markColor}`]),
    ...(motion === 'shine' ? [`--lp-shine: ${shineColor(lp.buttonColor)}`] : []),
  ].join('; ');
  const moves = lpMoves(lp);
  const pattern = shownLpPattern(lp);
  const patternHtml =
    pattern === null
      ? ''
      : `  <div id="lpPattern" class="lp-pattern-${pattern}" aria-hidden="true"></div>\n`;
  const classes = [
    'lp',
    `lp-align-${lp.align}`,
    `lp-v-${lp.verticalPosition}`,
    `lp-font-${lp.font}`,
    `lp-btn-${lp.buttonRadius}`,
    ...(moves ? [`lp-enter-${lp.entrance}`] : []),
    ...(motion === null ? [] : [`lp-go-${motion}`]),
    ...(markColor === null ? [] : [`lp-hm-${lp.headingMark}`]),
  ].join(' ');
  // ページの主題は最初の見出しだけ（h1 を 2 つ置かない）
  const first = lp.blocks.findIndex((b) => b.type === 'heading');
  const still = lp.blocks.map((block, i) => blockHtml(block, howTo, i === first ? 'h1' : 'h2'));
  const blocks = moves ? withEntrance(lp.blocks, still) : still;
  return `<div id="start" class="${classes}" style="${style}">
${lpBackdrop(lp.background, blurFile)}${patternHtml}  <div class="intro">
${blocks.map((l) => `    ${l}\n`).join('')}  </div>
</div>
`;
}

/** 編集画面のプレビューで渡すランタイム向けの指定 */
export function editorState(editor: PageEditor) {
  return {
    mode: editor.mode,
    view: editor.view,
    selected: editor.selected,
    focus: editor.focus ?? false,
    revision: editor.revision,
  };
}

// 編集画面がこのページのキー（元に戻す・やり直す）を聞けるように、開いたことを知らせる。直すたびにページを組み直すので、
// three.js や画像の読み込みを待つと、直した直後のキーが届かない
const TELL_OPENED =
  "<script>window.parent.postMessage({ source: 'ar360-editor', type: 'opened' }, window.origin);</script>\n";

/** 編集中は <base> で画像を読む場所を指し、ランタイムと three.js は書き出した時点の写しではなくいまのものから読む */
export function pageSources(editor: { base: string } | undefined): { base: string; code: string } {
  return editor === undefined
    ? { base: '', code: './' }
    : { base: `${TELL_OPENED}<base href="${escapeHtml(editor.base)}">\n`, code: '/editor/' };
}

/** 編集画面のプレビューで組み立てるときの指定（書き出すページには付けない） */
export type PageEditor = {
  /** ランタイム・three.js・画像を読む場所（例 /ar/<ID>/）。srcdoc で表示するので相対では読めない */
  base: string;
  /** lp = LP の部品を押して選ぶ、scene = 体験画面でオブジェクトを選んで動かす */
  mode: 'lp' | 'scene';
  /** 3D のプレビューで見ていた向き（組み立て直しても同じ向きから始める） */
  view: { yaw: number; pitch: number } | null;
  /** 選んでいるオブジェクト（LP なら部品）の番号 */
  selected: number | null;
  /** LP: 選んだ部品の文字にすぐ入力できるようにする（キャンバスで押して選んだとき） */
  focus?: boolean;
  /** 元に戻す・やり直すをした回数。ページから届く知らせに付け、戻す前のページで直した分を見分ける */
  revision: number;
};

/** ほかの JavaScript から読まれるファイル。読む側が届くのを待たずに読み始められるよう、先に知らせる */
export function modulePreloads(files: string[]): string {
  return files.map((file) => `<link rel="modulepreload" href="./${file}">\n`).join('');
}

/** ar360.js と three.module.js が順に読む JavaScript */
const NESTED_SCRIPTS = [
  'three.core.js',
  'ambient.js',
  'ambient-sound.js',
  'come-back.js',
  'context-lost.js',
  'frame-pace.js',
  'look-hint.js',
  'lp-countdown.js',
  'lp-share.js',
  'lp-start-button.js',
  'open-on-phone.js',
  'part-info.js',
  'photo-frame.js',
  'photo-paper.js',
  'photo-qr-load.js',
  'photo-qr.js',
  'photo-timer.js',
  'pick-up.js',
  'shapes.js',
  'spark-points.js',
  'tap-burst.js',
  'wake-lock.js',
];

/**
 * 360 度 AR の生成ページ（index.html）。ランタイムと three.js は同じフォルダから読む。
 * uploads は、アップロードした背景に粗い画像があるかを引くのに使う（編集画面は同じ PC から読むので渡さない）
 */
export function renderAr360Page(
  config: Ar360Config,
  editor?: PageEditor,
  uploads?: UploadedImage[],
): string {
  const { features } = config;
  const indent = (lines: string[]) => lines.map((l) => `  ${l}\n`).join('');
  const placements = placeObjects(config.objects, config.layout);
  const panoramaPreview = panoramaPreviewFile(config.background, uploads);
  const clearScene = clearSceneOf(config);
  const page = {
    ...config,
    placements,
    panorama: panoramaFile(config.background),
    panoramaPreview,
    // 全部見つけたときに替わる景色（docs/specs/find-game-clear-scene.md）
    ...(clearScene !== null && {
      clearPanorama: sceneFile(clearScene),
      clearPanoramaPreview: scenePreviewFile(clearScene),
    }),
  };
  const runtimeConfig = editor === undefined ? page : { ...page, editor: editorState(editor) };
  const { base, code } = pageSources(editor);

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${base}<title>${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(config.description)}">
${editor === undefined ? loadGuard(['three.module.js', 'ar360.js', 'ar360.css', ...NESTED_SCRIPTS]) : ''}<link rel="stylesheet" href="${code}ar360.css">
${editor === undefined ? modulePreloads(NESTED_SCRIPTS) : ''}</head>
<body>
<div id="bg"></div>
<video id="cam" playsinline muted autoplay></video>
<canvas id="gl"></canvas>

<div class="hud hud-top">
${indent(uiParts(config, 'top'))}</div>
<div class="hud hud-bottom">
${indent([LOOK_HINT, GUIDE, ...uiParts(config, 'bottom')])}</div>

<div id="reticle" aria-hidden="true"${config.ui.reticle && !hasDecoys(config) ? '' : ' hidden'}><svg viewBox="0 0 48 48" width="52" height="52">
  <circle class="track" cx="24" cy="24" r="16"/><circle class="prog" id="prog" cx="24" cy="24" r="16"/><circle class="dot" cx="24" cy="24" r="2.5"/>
</svg></div>
${features.findGame ? doneView(config) : ''}${photoView(config.ui)}
${renderLp(pageLp(config.lp, editor), howToText(config), panoramaPreview)}
<script type="application/json" id="ar-config">${embedJson(runtimeConfig)}</script>
<script type="module" id="ar-program">
import * as THREE from '${code}three.module.js';
import { startAr360 } from '${code}ar360.js';
startAr360(THREE, JSON.parse(document.getElementById('ar-config').textContent));
</script>
</body>
</html>
`;
}
