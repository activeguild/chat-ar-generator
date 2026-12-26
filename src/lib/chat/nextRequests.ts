import { type ArConfig, isImageTracking } from '../ar/config';
import {
  type Ar360Config,
  canLink,
  clearSceneOf,
  goMotion,
  type Lp,
  lpMoves,
  playsAmbientSound,
  playsClearSound,
  playsTapSound,
  shownHeadingMark,
  shownLpPattern,
  showsPhoto,
  takesLpPattern,
  tourScenes,
} from '../ar360/config';
import { MAX_BLOCKS } from '../ar360/editing';
import { textProblem } from '../ar360/readability';
import type { ImageTrackingConfig } from '../imageTracking/config';
import {
  canPickUp,
  hasPartInfo,
  hasSound,
  MAX_PARTS,
  playsPartAmbientSound,
  playsPartTapSound,
} from '../imageTracking/config';
import { canMove } from './partMotion';

/** 「次に頼めること」の案。label はボタンの文字、text は押すと入力欄に入る文（docs/specs/next-requests.md） */
export type NextRequest = { label: string; text: string };

const LOGO = { label: 'ロゴを入れる', text: '開始画面に、お店や会社のロゴを入れたいです。' };
const SHARE = {
  label: '友だちに送るボタンを付ける',
  text: '開始画面に、友だちに送れる共有ボタンを付けてください。',
};
const TARGET_ON_PC = {
  label: 'PC の画面でも試せるようにする',
  text: 'PC で開いた人が、画面に出したかざす画像にスマホをかざして試せるようにしてください。',
};
const AMBIENT = {
  label: '雪や紙吹雪を降らせる',
  text: '雪や紙吹雪のような周りの演出を付けたいです。雰囲気に合うものを提案してください。',
};
const AMBIENT_SOUND = {
  label: '景色に合う音を流す',
  text: '背景の景色に合う音（波や雨、小鳥の声など）を流したいです。合うものを提案してください。',
};
const PART_AMBIENT_SOUND = {
  label: '絵に合う音を流す',
  text: 'かざす画像の絵に合う音（波や雨、小鳥の声など）を、画像が見えている間、流したいです。合うものを提案してください。',
};
const FIREWORKS = { label: '花火を上げる', text: '花火が上がるようにしてください。' };
const FOUND_LIGHT = {
  label: '見つけた瞬間に光らせる',
  text: 'かざす画像を見つけた瞬間に、光が走る演出を付けたいです。雰囲気に合うものを提案してください。',
};
const TAP = {
  label: '押すと弾ける演出を付ける',
  text: '押すと紙吹雪などが出る演出を付けたいです。演出の候補を見せてください。',
};
const MOOD = {
  label: '色や雰囲気を変える',
  text: '全体の色や雰囲気を変えたいです。案をいくつか出してください。',
};
const SEASON = {
  label: '季節や行事に合わせる',
  text: 'お正月や夏祭りなど、季節や行事に合わせて全体を変えたいです。合うものの候補を見せてください。',
};
const SCENE = {
  label: '背景の景色を選び直す',
  text: '背景の景色を変えたいです。合う景色の候補を見せてください。',
};
const LAYOUT = {
  label: '物の並べ方を変える',
  text: '置いた物の並べ方を変えたいです。合う並べ方の候補を見せてください。',
};
const MOTION = {
  label: '物に動きを付ける',
  text: '置いた物に、揺れたり弾んだりする動きを付けたいです。合う動きの候補を見せてください。',
};
const ENTRANCE = {
  label: '登場のしかたを選ぶ',
  text: '置いた物が登場するときの動きを変えたいです。合う動きの候補を見せてください。',
};
const TAP_SOUND = {
  label: '押すと音が鳴るようにする',
  text: '置いた物を押すと音が鳴るようにしたいです。雰囲気に合う音を提案してください。',
};
const LP_ENTRANCE = {
  label: '開始画面に動きを付ける',
  text: '開始画面の文や画像が、順番に現れる動きを付けてください。',
};
const LP_BUTTON_MOTION = {
  label: '開始ボタンを目立たせる',
  text: '開始ボタンに、目を引く動きを付けたいです。動きの候補を見せてください。',
};
const LP_HEADING_MARK = {
  label: '見出しに飾りを付ける',
  text: '開始画面の見出しに、飾りを付けたいです。合う飾りの候補を見せてください。',
};
const LP_PATTERN = {
  label: '開始画面に模様を付ける',
  text: '開始画面の背景に模様を付けたいです。雰囲気に合うものを提案してください。',
};
const LP_PART = {
  label: '開始画面に載せるものを足す',
  text: '開始画面に、流れやお知らせなどの部品を足したいです。合う部品の候補を見せてください。',
};
const LP_SCENERY = {
  label: '開始画面で景色を見せる',
  text: '開始画面の後ろで、体験の景色をゆっくり回して見せてください。文字は読みやすくしてください。',
};
const PHOTO = {
  label: '記念写真を撮れるようにする',
  text: '体験中に記念写真を撮れるように、撮影ボタンを付けてください。',
};
const PHOTO_CAPTION = {
  label: '写真に文字を入れる',
  text: '撮った写真に、お店やイベントの名前を入れたいです。入れる文字は、',
};
const PHOTO_FRAME = {
  label: '写真に飾り枠を付ける',
  text: '撮った写真に飾り枠を付けたいです。雰囲気に合うものを提案してください。',
};
const FIND_GAME = {
  label: '見つけるゲームにする',
  text: '置いた物を見つけて遊べるゲームにしてください。',
};
const PICK_UP = {
  label: '物を手に取って見られるようにする',
  text: '物を押すと、目の前で回しながら見られるようにしてください。',
};
const COMPLETION = {
  label: 'クリアのメッセージを出す',
  text: '全部見つけたときに、メッセージを出したいです。伝えたいことは、',
};
const DECOY = {
  label: 'はずれの物を混ぜる',
  text: '見つけるゲームに、はずれの物も混ぜてください。',
};
const FIND_ORDER = {
  label: '番号の順に見つけてもらう',
  text: '見つけるゲームで、番号の順に見つけてもらうようにしてください。順番は、',
};
const HIDE_NAMES = {
  label: '見つけるまで名前を隠す',
  text: '見つけるゲームで、見つけるまで物の名前を隠してください。',
};
const FIND_HINT = {
  label: '見つからないときヒントを出す',
  text: '見つけるゲームで、なかなか見つからないときに、残りの物がどちらにあるかのヒントを出してください。',
};
const CLEAR_SCENE = {
  label: '全部見つけたら景色を変える',
  text: '見つけるゲームで、全部見つけたら背景の景色が変わるようにしてください。合う景色の候補を見せてください。',
};
const CLEAR_SOUND = {
  label: 'クリアしたら音が鳴るようにする',
  text: '見つけるゲームで、全部見つけたらお祝いの音が鳴るようにしてください。雰囲気に合う音を提案してください。',
};
const SCENE_TOUR = {
  label: 'ほかの景色へも行けるようにする',
  text: '体験する人が、ほかの景色へも順に移れるようにしたいです。合う景色の候補を見せてください。',
};
const LINK = {
  label: '申し込みや商品のページへ案内する',
  text: '押すとページが開くボタンを置きたいです。開く URL は、',
};
const PART_INFO = {
  label: '押すと説明が出るようにする',
  text: '置いた物を押すと、その物の説明が出るようにしてください。伝えたいことは、',
};
const FIND_INFO = {
  label: '見つけると説明が出るようにする',
  text: '見つけるゲームで、物を見つけたときに、その物の説明が出るようにしてください。伝えたいことは、',
};
const AUTO_LOOK = {
  label: '触らないと自動で見回すようにする',
  text: 'しばらく触らないでいると、景色がゆっくり回って周りを見せるようにしてください。',
};
const LINK_LINE = {
  label: '物を順に線でつなぐ',
  text: '置いた物どうしを、順番に線でつないでください。',
};
const GLOW = { label: '物を光らせる', text: '置いた物を光らせてください。' };

/** 模様が無く、敷いてもいまの文字の色で読める LP か */
const wantsPattern = (lp: Lp) =>
  takesLpPattern(lp) &&
  shownLpPattern(lp) === null &&
  textProblem({ ...lp, pattern: 'dots' }) === null;

const CONTENT_BLOCKS = [
  'faq',
  'overview',
  'steps',
  'photos',
  'countdown',
  'callout',
  'lineup',
  'stats',
  'compare',
  'voices',
  'logos',
  'schedule',
] as const;

/** 画像や模様を選んで敷いた LP には、それをやめる案になるので勧めない */
const wantsScenery = (lp: Lp) =>
  lp.background.type !== 'turningPanorama' &&
  lp.background.type !== 'image' &&
  shownLpPattern(lp) === null;

const lacksBlock = (lp: Lp, type: Lp['blocks'][number]['type']) =>
  lp.blocks.length < MAX_BLOCKS && !lp.blocks.some((b) => b.type === type);

/** 載せる内容のある部品を、まだ 1 つも足していない LP か */
const wantsPart = (lp: Lp) => CONTENT_BLOCKS.every((type) => lacksBlock(lp, type));

const wantsHeadingMark = (lp: Lp) =>
  shownHeadingMark(lp) === null && lp.blocks.some((b) => b.type === 'heading');

/** [出す条件, 案]。上から順に並べる */
type Rule = [boolean, NextRequest];

function ar360Rules(config: Ar360Config): Rule[] {
  const { lp, ui, features, objects, layout } = config;
  const photo = showsPhoto(ui.photo);
  const {
    findGame,
    completion,
    ambient,
    fireworks,
    tap,
    findOrder,
    hideNames,
    findHint,
    pickUp,
    autoLook,
    linkLine,
  } = features;
  const decoys = objects.some((o) => o.decoy);
  const explains = objects.some((o) => o.info);
  // 全部見つけたときの景色と景色めぐりは、一緒に使えない
  const oneScene = clearSceneOf(config) === null && tourScenes(config).length === 0;
  return [
    [lacksBlock(lp, 'logo'), LOGO],
    [!photo, PHOTO],
    [photo && !ui.photoCaption, PHOTO_CAPTION],
    [photo && (ui.photoFrame ?? 'none') === 'none', PHOTO_FRAME],
    [!findGame, FIND_GAME],
    [!findGame && !explains, PART_INFO],
    [!findGame && !pickUp, PICK_UP],
    [findGame && completion?.type !== 'message', COMPLETION],
    [findGame && !decoys && !findOrder, DECOY],
    [findGame && !decoys && !findOrder && objects.length > 1, FIND_ORDER],
    [findGame && !hideNames && objects.some((o) => o.label), HIDE_NAMES],
    [findGame && !decoys && !findHint, FIND_HINT],
    [findGame && !explains, FIND_INFO],
    [findGame && oneScene, CLEAR_SCENE],
    [findGame && !playsClearSound(config), CLEAR_SOUND],
    [oneScene, SCENE_TOUR],
    [lacksBlock(lp, 'share'), SHARE],
    [ambient === undefined || ambient.type === 'none', AMBIENT],
    [!playsAmbientSound(config), AMBIENT_SOUND],
    [!fireworks, FIREWORKS],
    [tap === undefined || tap === 'none', TAP],
    [!playsTapSound(config), TAP_SOUND],
    [!lpMoves(lp), LP_ENTRANCE],
    [goMotion(lp) === null, LP_BUTTON_MOTION],
    [wantsHeadingMark(lp), LP_HEADING_MARK],
    [wantsPattern(lp), LP_PATTERN],
    [wantsPart(lp), LP_PART],
    [wantsScenery(lp), LP_SCENERY],
    [!objects.some((o) => o.glow), GLOW],
    [(features.entrance ?? 'pop') === 'pop', ENTRANCE],
    [objects.every((o) => (o.motion ?? 'float') === 'float'), MOTION],
    [!findGame && !autoLook, AUTO_LOOK],
    [!linkLine && canLink(config), LINK_LINE],
    [objects.length > 1 && layout.type !== 'manual', LAYOUT],
    [true, SCENE],
  ];
}

function imageTrackingRules(config: ImageTrackingConfig): Rule[] {
  const { target, lp, features, parts } = config;
  const { ambient, fireworks, tap } = features;
  const linked = parts.some((p) => p.type === 'link' || (p.type === 'card' && p.links.length > 0));
  const movable = parts.filter(canMove);
  const explains = parts.some((p) => ['shape', 'image', 'text'].includes(p.type));
  // 声だけの部品にも、使わない appear が書かれている
  const shown = parts.filter((p) => p.type !== 'narration');
  // 登場の仕方は必ず書かれているので、大きく動くものをまだ使っていないかで見る
  const surprises = shown.some((p) => ['stand', 'drop', 'spin'].includes(p.appear));
  return [
    [lacksBlock(lp, 'logo'), LOGO],
    [parts.length < MAX_PARTS && !linked, LINK],
    [explains && !hasPartInfo(config), PART_INFO],
    [!features.pickUp && parts.some(canPickUp), PICK_UP],
    [lacksBlock(lp, 'share'), SHARE],
    [!target.showOnPc, TARGET_ON_PC],
    [(features.foundLight ?? 'none') === 'none', FOUND_LIGHT],
    [ambient.type === 'none', AMBIENT],
    [!hasSound(config) && !playsPartAmbientSound(features), PART_AMBIENT_SOUND],
    [!fireworks, FIREWORKS],
    [tap === undefined || tap.type === 'none', TAP],
    [!playsPartTapSound(features), TAP_SOUND],
    [shown.length > 0 && !surprises, ENTRANCE],
    [movable.length > 0 && movable.every((p) => (p.motion ?? 'still') === 'still'), MOTION],
    [!lpMoves(lp), LP_ENTRANCE],
    [goMotion(lp) === null, LP_BUTTON_MOTION],
    [wantsHeadingMark(lp), LP_HEADING_MARK],
    [wantsPattern(lp), LP_PATTERN],
    [wantsPart(lp), LP_PART],
  ];
}

/** いまの設定でまだ使っていないものを、頼む文つきで返す。最後の「季節や行事に合わせる」「色や雰囲気を変える」はいつもある */
export function nextRequests(config: ArConfig): NextRequest[] {
  const rules = isImageTracking(config) ? imageTrackingRules(config) : ar360Rules(config);
  return [...rules.filter(([wanted]) => wanted).map(([, request]) => request), SEASON, MOOD];
}
