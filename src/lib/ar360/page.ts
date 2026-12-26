import { type HowTo, howToHtml, INFO_STEP, pickUpStep } from '../ar/howTo';
import { loadGuard } from '../ar/loadGuard';
import { lpTheme } from '../ar/theme';
import type { UploadedImage } from '../projects/types';
import {
  type Ar360Config,
  ambientSoundWord,
  clearSceneOf,
  clearShare,
  explainsObjects,
  goMotion,
  hasDecoys,
  hasFindOrder,
  hidesNames,
  type Lp,
  type LpBlock,
  linksObjects,
  lpMoves,
  picksUp,
  playsAmbientSound,
  playsClearSound,
  playsTapSound,
  type StepIcon,
  shownLpPattern,
  showsPhoto,
  stepIcon,
  tourScenes,
} from './config';
import { escapeHtml } from './escapeHtml';
import { foundListView } from './foundList';
import { placeObjects } from './layout';
import { headingMarkColor, shineColor } from './readability';
import {
  panoramaFile,
  panoramaPreviewFile,
  sceneFile,
  sceneName,
  scenePreviewFile,
} from './scenes';

// 流れの絵のうち、体験中のボタンと同じ絵を使うもの（絵の名前が違う）
const STEP_ICON_CLASS: Partial<Record<StepIcon, string>> = { camera: 'shoot' };

// <script> の中に置く JSON。`</script>` や `<!--` で抜け出せないよう、< を < にする
export function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** 見つけるゲームで探す物の数（はずれは数えない。見つけるゲームが OFF の間、はずれは効かない） */
function targetCount({ features, objects }: Ar360Config): number {
  return objects.filter((o) => !(features.findGame && o.decoy === true)).length;
}

/** 見つけるゲームの「使い方」の手順。はずれ・順番・回る物で、見つけ方が変わる */
function findStep(config: Ar360Config): HowTo['steps'][number] {
  const order = hasFindOrder(config) ? '番号の順に探します。' : '';
  // 回る物は見つめても見つからない（ar360.js の updateGaze）
  const orbiting = config.objects.filter((o) => o.orbit !== undefined).length;
  // はずれがあると、見つめる判定は働かない（ar360.js の tapOnly）
  if (hasDecoys(config)) {
    return { icon: 'tap', title: '探している物を押す', detail: 'はずれの物も混ざっています' };
  }
  if (orbiting === config.objects.length) {
    return { icon: 'tap', title: '回っている物を押す', detail: `${order}押すと見つかります` };
  }
  return {
    icon: 'look',
    // 照準を出さなくても、見つめる判定は画面の中央で働く
    title: `物を${config.ui.reticle ? '照準' : '画面の真ん中'}に合わせて待つ`,
    detail: `${order}${orbiting > 0 ? '回っている物は、押して見つけます' : '押しても見つけられます'}`,
  };
}

function howTo(config: Ar360Config): HowTo {
  const { features } = config;
  const steps: HowTo['steps'] = [
    {
      icon: 'allow',
      title: '「許可」を選ぶ',
      detail: '傾きに合わせて景色を動かすために使います',
    },
    {
      icon: 'phone',
      title: 'スマホを動かして見回す',
      detail: 'センサーを使えないときは、画面をなぞって見回せます',
    },
  ];
  if (features.findGame) steps.push(findStep(config));
  // 説明のある物は、押すと説明が出るだけで手に取れない（ar360.js の tap）
  if (picksUp(config) && config.objects.some((o) => !o.info)) {
    steps.push(pickUpStep(explainsObjects(config)));
  }
  if (!features.findGame && explainsObjects(config)) steps.push(INFO_STEP);

  // 歩けるときの ↑・↓ は前後の移動なので、見回しには使わない（R29）
  const more = [
    features.walking
      ? 'パソコンでは、ドラッグ（または←・→キー）で見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。'
      : 'パソコンでは、ドラッグ（または←・→・↑・↓キー）で見回せます。',
    '360度画像の背景では、ピンチやマウスのホイールで拡大できます。',
  ];
  if (config.ui.viewToggle !== 'none') {
    more.push('「カメラ」を押すと、カメラに映る実際の景色に切り替わります。');
  }
  if (tourScenes(config).length > 0) {
    more.push('画面の下の「‹」「›」を押すと、ほかの景色に移れます。');
  }
  if (linksObjects(config)) {
    more.push(
      features.findGame
        ? '見つけた物は、順番に線でつながっていきます。'
        : '置いた物は、順番に線でつながっています。',
    );
  }
  if (playsAmbientSound(config)) {
    more.push(
      config.ui.sound === 'none'
        ? `${ambientSoundWord(features.ambientSound)}が流れます。`
        : `${ambientSoundWord(features.ambientSound)}が流れます（「音あり」を押すと消せます）。`,
    );
  }
  if (playsTapSound(config)) {
    more.push(
      config.ui.sound === 'none'
        ? '物を押すと音が鳴ります。'
        : '物を押すと音が鳴ります（「音あり」を押すと消せます）。',
    );
  }
  if (playsClearSound(config)) {
    more.push(
      config.ui.sound === 'none'
        ? '全部見つけると音が鳴ります。'
        : '全部見つけると音が鳴ります（「音あり」を押すと消せます）。',
    );
  }
  if (hidesNames(config) && config.objects.some((o) => o.label)) {
    more.push('物の名前は、見つけると分かります。');
  }
  if (features.findGame && explainsObjects(config)) {
    more.push('説明のある物は、見つけると説明が出ます。「＋」を押すと、もう一度読めます。');
  }
  return {
    heading: features.findGame ? '遊び方' : '使い方',
    steps,
    moreHeading: 'パソコンでの操作・拡大など',
    more,
  };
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

/** 操作の帯のボタンの中身。絵は runtime/ar360.css の .icon-<名前> */
const toolBody = (icons: string[], name: string) =>
  `${icons.map((icon) => `<i class="icon icon-${icon}" aria-hidden="true"></i>`).join('')}<span>${name}</span>`;

/** 音のボタン（360 度・画像トラッキングの両方で使う）。絵は aria-pressed で替わる */
export const SOUND_TOOL = `<button class="tool" id="snd" type="button" aria-pressed="true">${toolBody(['sound', 'muted'], '音あり')}</button>`;

// no-shutter は、撮影までの秒を数えている間に開いたカードが、「中止」の無い帯をしまうための印
export function dock(tools: string[]): string[] {
  if (tools.length === 0) return [];
  const mark = tools.some((tool) => tool.includes('id="photo"')) ? '' : ' no-shutter';
  return [`<div class="dock${mark}" role="group" aria-label="操作">${tools.join('')}</div>`];
}

/** 景色めぐりで、始めの景色に出す名前。アップロードした画像には名前が無い */
function firstSceneName({ background }: Ar360Config): string {
  return background.type === 'scene' ? sceneName(background.scene) : 'はじめの景色';
}

/** 景色めぐりの帯（docs/specs/scene-tour.md）。名前と数は scenery-tour.js が替える */
function sceneTourBar(config: Ar360Config): string[] {
  const count = tourScenes(config).length;
  if (count === 0) return [];
  const button = (id: string, icon: string, name: string) =>
    `<button id="${id}" type="button" aria-label="${name}"><i class="icon icon-${icon}" aria-hidden="true"></i></button>`;
  return [
    `<div class="scene-tour" role="group" aria-label="景色">${button('scenePrev', 'prev', '前の景色')}<p id="sceneName" role="status"><span>${firstSceneName(config)}</span> <small>1 / ${count + 1}</small></p>${button('sceneNext', 'next', '次の景色')}</div>`,
  ];
}

// 上・下それぞれの中での並び順（設定では場所だけを選ぶ）。見つけた数と目盛りは 1 つの面に、操作は 1 段の帯にまとめる
function uiParts(config: Ar360Config, slot: Slot): string[] {
  const { ui } = config;
  const at = (parts: [Ui[keyof Ui] | undefined, string][]) =>
    parts.filter(([place]) => place === slot).map(([, html]) => html);
  const status = at([
    [
      ui.counter,
      `<button id="count" type="button" aria-haspopup="dialog"><span>${firstCount(config)}</span><i class="icon icon-list" aria-hidden="true"></i></button>`,
    ],
    [ui.compass, '<canvas id="tape" aria-label="向きの目盛り"></canvas>'],
  ]);
  const tools = at([
    [ui.sound, SOUND_TOOL],
    [
      ui.recenter,
      `<button class="tool" id="reset" type="button" aria-label="正面へ戻る">${toolBody(['front'], '正面へ')}</button>`,
    ],
    [
      ui.photo,
      `<button class="shutter" id="photo" type="button" aria-label="撮影"><span><i class="icon icon-shoot" aria-hidden="true"></i><b>中止</b></span></button><button class="tool" id="photoTimer" type="button" aria-label="タイマー なし">${toolBody(['timer'], 'タイマー')}</button>`,
    ],
    [
      ui.viewToggle,
      `<button class="tool" id="mCam" type="button">${toolBody(['camera', 'panorama'], 'カメラ')}</button>`,
    ],
  ]);
  // 説明を読んでいる間は、目盛りだけを残す（見つけた数だけの面はしまう）
  const kind = ui.compass === slot ? 'status has-tape' : 'status';
  return [
    ...(status.length === 0 ? [] : [`<div class="${kind}">${status.join('')}</div>`]),
    ...dock(tools),
  ];
}

const CLOSE_ICON = '<i class="icon icon-close" aria-hidden="true"></i>';

// タイマーの残りの秒数（docs/specs/photo-timer.md）と、撮影ボタン（R26）の写真のプレビューと、撮った瞬間に白く光る幕。ボタンを出さないときは置かない
function photoView(ui: Ui): string {
  if (!showsPhoto(ui.photo)) return '';
  // 光る幕はプレビューの上に重ねる（写真ができてプレビューを出すときに光らせる。決定 159）
  return `<div id="photoCount" role="status" aria-atomic="true"></div>
<div id="photoView" role="dialog" aria-modal="true" aria-label="撮影した写真" hidden>
  <img id="photoImg" alt="撮影した写真">
  <div class="row"><button class="btn btn-main" id="photoSave" type="button"><i class="icon icon-save" aria-hidden="true"></i><span>保存・共有</span></button><button class="btn-close" id="photoClose" type="button" aria-label="閉じる">${CLOSE_ICON}</button></div>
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
  const codeBox = codeText
    ? `<div class="done-code"><strong id="doneCode" translate="no">${escapeHtml(codeText)}</strong><button id="doneCopy" type="button" aria-label="コードをコピー"><i class="icon icon-copy" aria-hidden="true"></i><span>コピー</span></button><p id="doneCopied" role="status"></p></div>`
    : '';
  // こすって出すときは、枠の全体に面を重ねる（runtime/scratch.js が敷く）
  const code =
    codeBox && completion.codeScratch
      ? `\n  <div class="done-scratch"><div class="done-cover-area">${codeBox}<canvas id="doneCover" aria-hidden="true"></canvas></div><button class="btn btn-text" id="doneReveal" type="button">こすらずに見る</button></div>`
      : codeBox && `\n  ${codeBox}`;
  const photo = showsPhoto(config.ui.photo)
    ? '\n  <button class="btn btn-main" id="donePhoto" type="button"><i class="icon icon-shoot" aria-hidden="true"></i><span>記念写真を撮る</span></button>'
    : '';
  const share = clearShare(config);
  const shared = share ? '\n  <p id="doneShared" role="status"></p>' : '';
  const send = share
    ? `\n  <button class="btn btn-line" id="doneShare" type="button"><i class="icon icon-share" aria-hidden="true"></i><span>${escapeHtml(share.text)}</span></button>`
    : '';
  return `<div id="done" class="card" role="dialog" aria-labelledby="doneHeading" hidden><div class="panel done-box">
<button class="btn-close" id="doneClose" type="button" aria-label="閉じる">${CLOSE_ICON}</button>
<div class="done-body">
  <p class="done-count">${count}</p>
  <h2 id="doneHeading">${escapeHtml(completion.heading)}</h2>${text}${code}${shared}
</div>
<div class="done-actions">${photo}${send}
  <button class="btn btn-text" id="doneReplay" type="button">もう一度遊ぶ</button>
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
  if (background.type === 'blurredPanorama' || background.type === 'turningPanorama') {
    const style =
      blurFile === undefined ? '' : ` style="background-image: url(&quot;./${blurFile}&quot;)"`;
    if (background.type === 'blurredPanorama') {
      return `  <div id="lpPano" aria-hidden="true"${style}></div>\n`;
    }
    // 回る景色はランタイムが 3D で描く。描けるまでと、描けない端末では、ぼかした景色を見せておく
    return `  <div id="lpPano" class="lp-pano-turning" aria-hidden="true"${style}></div>
  <div id="lpShade" aria-hidden="true" style="--lp-dim: ${background.dim}"></div>\n`;
  }
  if (background.type === 'image') {
    return `  <div id="lpImage" aria-hidden="true" style="background-image: url(&quot;./${background.file}&quot;); --lp-dim: ${background.dim}"></div>\n`;
  }
  return '';
}

/**
 * LP の編集画面で直すたびにページを組み直すので、前に描いた景色の絵（runtime/lp-scenery.js の keepStill）があれば、
 * 描けるまでそれを見せる。無いと、直すたびにぼかした景色へ戻ってちらつく。ランタイムを読む前に差し替える
 */
function lpStill(config: Ar360Config, editor: PageEditor | undefined): string {
  if (editor?.mode !== 'lp' || config.lp.background.type !== 'turningPanorama') return '';
  const key = editor.base + JSON.stringify(config.background);
  return `
<script id="lp-still">(function () {
  var pano = document.getElementById('lpPano');
  pano.dataset.still = ${embedJson(key)};
  try {
    var still = JSON.parse(sessionStorage.getItem('ar360-lp-still'));
    if (still === null || still.key !== pano.dataset.still) return;
    pano.style.backgroundImage = 'url("' + still.image + '")';
    pano.classList.add('lp-pano-still');
  } catch (err) {
    console.warn(err);
  }
})();</script>`;
}

/** 半角を 1、全角（★・℃ などの記号も）を 2 と数えた幅。これを超える数字は、2 列に並べると 320px の画面で折り返す */
const STAT_WIDTH = 8;
const statWidth = (value: string) =>
  [...value].reduce((sum, char) => sum + (char < '\u2000' ? 1 : 2), 0);

function blockHtml(
  block: LpBlock,
  before: LpBlock | undefined,
  guide: HowTo,
  headingTag: 'h1' | 'h2',
): string {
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
      return howToHtml(guide, before?.type !== 'heading');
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
      return `<ol class="lp-steps${block.steps.some(stepIcon) ? ' lp-steps-pictures' : ''}" role="list">${block.steps
        .map((step) => {
          const icon = stepIcon(step);
          const open = icon
            ? `<li class="lp-step-picture"><i class="icon icon-${STEP_ICON_CLASS[icon] ?? icon}" aria-hidden="true"></i>`
            : '<li>';
          const detail = step.detail.trim() === '' ? '' : `<p>${escapeHtml(step.detail)}</p>`;
          return `${open}<div><strong>${escapeHtml(step.title)}</strong>${detail}</div></li>`;
        })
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
    // 写真は名前のすぐ横に出るので、読み上げでは飛ばす
    case 'lineup':
      return `<ul class="lp-lineup" role="list">${block.entries
        .map(({ file, name, sub, detail, badge }) => {
          const image = file === '' ? '' : `<img src="./${file}" alt="" loading="lazy">`;
          const price = sub.trim() === '' ? '' : `<span>${escapeHtml(sub)}</span>`;
          const text = detail.trim() === '' ? '' : `<p>${escapeHtml(detail)}</p>`;
          const mark =
            badge && badge.text.trim() !== ''
              ? `<b class="lp-badge lp-badge-${badge.look}">${escapeHtml(badge.text)}</b>`
              : '';
          return `<li>${image}<div>${mark}<strong>${escapeHtml(name)}</strong>${price}${text}</div></li>`;
        })
        .join('')}</ul>`;
    // 大きさがまちまちに見えないように、1 つでも長ければ全部を小さくする
    case 'stats': {
      const long =
        block.figures.length > 1 &&
        block.figures.some(({ value }) => statWidth(value) > STAT_WIDTH);
      return `<ul class="lp-stats${long ? ' lp-stats-long' : ''}" role="list">${block.figures
        .map(
          ({ value, label }) =>
            `<li><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></li>`,
        )
        .join('')}</ul>`;
    }
    case 'voices':
      return `<ul class="lp-voices" role="list">${block.voices
        .map(({ text, by }) => {
          const who = by.trim() === '' ? '' : `<span>${escapeHtml(by)}</span>`;
          return `<li><blockquote>${escapeHtml(text)}</blockquote>${who}</li>`;
        })
        .join('')}</ul>`;
    // 2 個・4 個は、広い画面でも 2 列のほうが行がそろう
    case 'logos': {
      const classes = [
        'lp-logos',
        ...(block.plate ? ['lp-logos-plate'] : []),
        ...(block.logos.length === 2 || block.logos.length === 4 ? ['lp-logos-pairs'] : []),
      ];
      // Chromium は figcaption を figure の名前にしないので、名前も付ける
      const [label, caption] =
        block.title.trim() === ''
          ? ['', '']
          : [
              ` aria-label="${escapeHtml(block.title)}"`,
              `<figcaption>${escapeHtml(block.title)}</figcaption>`,
            ];
      const items = block.logos.map(({ file, name }, i) => {
        const alt = name.trim() === '' ? `ロゴ ${i + 1}` : escapeHtml(name);
        return `<li><img src="./${file}" alt="${alt}" loading="lazy"></li>`;
      });
      return `<figure class="${classes.join(' ')}"${label}>${caption}<ul role="list" aria-label="ロゴ">${items.join('')}</ul></figure>`;
    }
    case 'schedule':
      return `<ol class="lp-schedule" role="list">${block.plans
        .map(({ time, title, detail }) => {
          const more = detail.trim() === '' ? '' : `<p>${escapeHtml(detail)}</p>`;
          return `<li><span>${escapeHtml(time)}</span><strong>${escapeHtml(title)}</strong>${more}</li>`;
        })
        .join('')}</ol>`;
    // step を書くと、iPhone の読み上げのスワイプがその幅でしか動かない（省くと 5% ほど）。
    // 境目は lp-compare.js が動かす。名前は画像の代わりの文で読まれるので、2 回読ませない
    case 'compare': {
      const side = (file: string, label: string, name: string) => {
        const plain = label.trim() === '';
        const tag = plain ? '' : `<b aria-hidden="true">${escapeHtml(label)}</b>`;
        return `<div><img src="./${file}" alt="${plain ? name : escapeHtml(label)}" loading="lazy">${tag}</div>`;
      };
      const caption =
        block.caption.trim() === '' ? '' : `<figcaption>${escapeHtml(block.caption)}</figcaption>`;
      return `<figure class="lp-compare lp-compare-${block.shape}"><div class="lp-compare-frame">${side(block.before, block.beforeLabel, '左の写真')}${side(block.after, block.afterLabel, '右の写真')}<input type="range" min="0" max="100" value="50" autocomplete="off" aria-label="写真の境目" aria-valuetext="左の写真が 50% 見えています"><i aria-hidden="true"></i></div>${caption}</figure>`;
    }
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
 * LP（#start）の HTML。guide は「使い方」の部品に出すもの、
 * blurFile は「ぼかした背景」に敷く画像
 */
export function renderLp(lp: Lp, guide: HowTo, blurFile?: string): string {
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
  const still = lp.blocks.map((block, i) =>
    blockHtml(block, lp.blocks[i - 1], guide, i === first ? 'h1' : 'h2'),
  );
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
  'auto-look.js',
  'clear-sound.js',
  'come-back.js',
  'context-lost.js',
  'find-hint.js',
  'firework-shapes.js',
  'found-list.js',
  'frame-pace.js',
  'link-line.js',
  'look-hint.js',
  'lp-compare.js',
  'lp-countdown.js',
  'lp-scenery.js',
  'lp-scroll-in.js',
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
  'scenery-tour.js',
  'scratch-surface.js',
  'scratch.js',
  'shapes.js',
  'share-url.js',
  'spark-points.js',
  'tap-burst.js',
  'tap-sound.js',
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
  const tour = tourScenes(config);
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
    // 体験する人が順に移れる景色。始めの景色は panorama（docs/specs/scene-tour.md）
    ...(tour.length > 0 && {
      tour: [
        { name: firstSceneName(config) },
        ...tour.map((scene) => ({
          name: sceneName(scene),
          panorama: sceneFile(scene),
          panoramaPreview: scenePreviewFile(scene),
        })),
      ],
    }),
  };
  const runtimeConfig = editor === undefined ? page : { ...page, editor: editorState(editor) };
  const { base, code } = pageSources(editor);
  const theme = lpTheme(config.lp);

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${base}<title>${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(config.description)}">
${editor === undefined ? loadGuard(['three.module.js', 'ar360.js', 'ar360.css', ...NESTED_SCRIPTS]) : ''}<link rel="stylesheet" href="${code}ar360.css">
${editor === undefined ? modulePreloads(NESTED_SCRIPTS) : ''}</head>
<body class="${theme.classes}" style="${theme.style}">
<div id="bg"></div>
<video id="cam" playsinline muted autoplay></video>
<canvas id="gl"></canvas>

<div class="hud hud-top">
${indent(uiParts(config, 'top'))}</div>
<div class="hud hud-bottom">
${indent([LOOK_HINT, GUIDE, ...sceneTourBar(config), ...uiParts(config, 'bottom')])}</div>

<div id="reticle" aria-hidden="true"${config.ui.reticle && !hasDecoys(config) ? '' : ' hidden'}><svg viewBox="0 0 48 48" width="52" height="52">
  <circle class="edge" cx="24" cy="24" r="16"/><circle class="track" cx="24" cy="24" r="16"/><circle class="prog" id="prog" cx="24" cy="24" r="16"/><circle class="dot" cx="24" cy="24" r="2.5"/>
</svg></div>
${features.findGame ? doneView(config) : ''}${foundListView(config)}${photoView(config.ui)}
${renderLp(pageLp(config.lp, editor), howTo(config), panoramaPreview)}${lpStill(config, editor)}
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
