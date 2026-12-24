import { AMBIENT_DEFAULT_COLORS } from '../ar360/presets';
import type { ImageTrackingConfig, ImageTrackingPresetId, TAP_TYPES } from './config';

/** タップの演出の既定の色。星だけは周囲の演出と変える（周囲の演出の白い星は、白い紙面の上では見えない） */
export const TAP_DEFAULT_COLORS: Record<(typeof TAP_TYPES)[number], string[]> = {
  confetti: AMBIENT_DEFAULT_COLORS.confetti,
  sparkle: AMBIENT_DEFAULT_COLORS.sparkle,
  hearts: AMBIENT_DEFAULT_COLORS.hearts,
  stars: ['#FFC21A', '#FF8A3D'],
};

export type ImageTrackingPreset = {
  id: ImageTrackingPresetId;
  label: string;
  /** 合う目的（Claude が提案の理由に使う） */
  purpose: string;
  /**
   * 元にした、世の中で運用された画像トラッキングの AR の事例（docs/research/image-tracking-cases.md）。
   * 開発の記録で、Claude には渡さない（渡すとユーザーに見える文に名前が出ることがある）
   */
  examples: string;
  /** 部品の初期の構成（Claude に伝える出発点。素材の名前は会話で決める） */
  parts: string;
  features: ImageTrackingConfig['features'];
  ui: ImageTrackingConfig['ui'];
  /** 初期値のほかに Claude に伝えること */
  note?: string;
};

/**
 * 画像トラッキングのプリセット（R3・R20）。世の中で運用された事例（はじめの 4 つは 13 件、後の 4 つは 33 件の時点）で
 * よく使われ、AI で組み立てやすい型を開発時に選んだもの。設定一式の出発点で、選んだ後もどの部品も足し引きできる
 */
export const IMAGE_TRACKING_PRESETS: ImageTrackingPreset[] = [
  {
    id: 'moviePoster',
    label: '動くポスター',
    purpose:
      'ポスター・パッケージにかざすと動画が重なって流れる。映画・番組・イベントの告知、商品の紹介',
    examples:
      '映画「1917」の AR ポスター、「The Patrick Star Show」の WebAR ポスター、REEL Labels の WebAR、松江市の「動く年賀状」、サッポロ生ビール黒ラベル「#20歳の自分へ」の AR、マウントレーニア「深い癒やし水景×水音AR」など',
    parts:
      '動画（fitImage true・loop false・appear instant）1 つ。終わった後に出すリンクのボタン（afterVideo true）を足せる',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'bottom' },
    note: '動画は ask_user（image: true・purpose: "video"）で頼む',
  },
  {
    id: 'popOut',
    label: '飛び出す演出',
    purpose:
      '画像から 3D の形・文字・透過画像が飛び出して立ち上がる。イベントの告知、お祝い、作品や商品を楽しく見せる',
    examples:
      'シマネジェットフェスのポスター AR、Elysian Brewery のハロウィンの箱 AR、テートの作品 AR、「DC がんばれ！スーパーペット」の Amazon の箱 AR、Citrus World と Disney のジュースの箱 AR、「ポケットモンスター ソード・シールド」のパッケージ AR、Coldplay・BTS のジャケット AR、Sam Smith「Diamonds」のアルバムアート AR など',
    parts:
      '3D の形 2〜4 個と文字 1 つ（appear pop・z 0.1〜0.4。tilt は見る向きに合わせる）。透過 PNG の画像の部品を立ち上がらせてもよい',
    features: {
      fireworks: false,
      ambient: { type: 'sparkle', colors: ['#FFF4C2', '#9FE7FF'], amount: 'normal' },
    },
    ui: { sound: 'none' },
  },
  {
    id: 'infoCard',
    label: '解説カード',
    purpose:
      '紙面・チラシ・商品の上に解説のパネルとリンクを出す。記事の補足、商品の詳しい説明、案内',
    examples: '日経新聞の「日経AR」など',
    parts:
      '解説カード 1〜2 枚（appear fade・tilt 0〜20。画像の横か下に置く。リンクはユーザーが書いた URL だけ）',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'none' },
    note: 'リンクを入れるときは、ユーザーに URL を書いてもらう',
  },
  {
    id: 'talkingCharacter',
    label: 'キャラクターが話す',
    purpose:
      'キャラクターが画像から現れて、吹き出しと声で話しかける。施設・商品の紹介、キャンペーンのメッセージ',
    examples:
      '鎌倉殿の13人「しゃべる肖像画ポスター」、きのこの山・たけのこの里の AR メッセージ、TIME 誌の表紙 AR、カゴメの「プルスウルトラAR」など',
    parts:
      'キャラクター 1 つ（appear pop。tilt は見る向きに合わせる）。素材は透過 PNG（吹き出し 1〜3 個と声の MP3）か、グリーンバックの MP4',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'bottom' },
    note: '素材を聞いてから、透過 PNG なら ask_user（purpose: "lp"）、MP4 なら purpose: "video"、声は purpose: "audio" で頼む',
  },
  {
    id: 'fireworks',
    label: '花火でお祝い',
    purpose:
      '紙面・チラシ・カードにかざすと、画像の上に花火が上がってお祝いの文字が飛び出す。記念日・周年・催しの代わりの体験',
    examples: '信濃毎日新聞の「実験 ARおうち花火大会」など',
    parts: '文字 1 つ（appear pop・z 0.2〜0.4。tilt は見る向きに合わせる）。3D の形を足してもよい',
    features: { fireworks: true, ambient: { type: 'none' } },
    ui: { sound: 'none' },
  },
  {
    id: 'guideVideo',
    label: '手引きの動画',
    purpose:
      '掲示物・手引き・紙面の横に、小さな動画と解説カードが出る。作業の手順・研修・使い方の説明、記事の解説',
    examples: "Papa Murphy's の従業員研修の AR、日経新聞の「日経AR」など",
    parts:
      '動画 1 つ（fitImage false・loop false・appear fade・size 0.8。画像を隠さないよう横か上に置く）と、解説カード 1 枚（appear fade・画像の下か反対の横）',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'bottom' },
    note: '動画は ask_user（image: true・purpose: "video"）で頼む。動画が届くまでは解説カードだけで書き出してよい',
  },
  {
    id: 'popUpBook',
    label: '飛び出す絵本',
    purpose:
      '画像から絵が何枚か順に立ち上がり、ナレーションで物語を語る。ブランド・施設・地域の歴史や成り立ちの紹介、作品の世界観',
    examples: 'ジャックダニエルのラベル AR、TIME 誌の表紙 AR など',
    parts:
      '画像 2〜4 枚（透過 PNG がよい。tilt は見る向きに合わせ、y を 0.15 ずつずらして奥から手前に並べる。tilt が 30 以上なら appear stand で delay を手前から 0・0.4・0.8…、30 より小さければ appear pop で delay を奥から 0・0.4・0.8…と付ける）と、narration 1 つ',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'bottom' },
    note: '絵は ask_user（purpose: "lp"）で 1 枚ずつ、ナレーションは purpose: "audio" で頼む。ナレーションが無ければ narration を入れず、ui.sound を none にする',
  },
  {
    id: 'slideshow',
    label: '試し読み・アルバム',
    purpose:
      '表紙・冊子・カードにかざすと画像が何枚か出て、ボタンでページを送って読める。本の試し読み、商品や作品の写真の紹介、思い出のアルバム',
    examples: 'コミックガイドブック「B+LIBRARY vol.3」の AR 試し読みなど',
    parts:
      'slides 1 つ（files 2〜10 枚・appear fade・size 0.9。tilt は見る向きに合わせる）。リンクのボタンを足してもよい',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'none' },
    note: 'ページにする画像は ask_user（purpose: "lp"）で 1 枚ずつ頼み、2 枚以上届いてから slides で書き出す（届くまでは文字で仮に置く）',
  },
];

/** Claude に渡すプリセットの説明（システムプロンプトに入れる） */
export function imageTrackingPresetGuide(): string {
  return IMAGE_TRACKING_PRESETS.map((p) =>
    [
      `- ${p.id}（${p.label}・画像トラッキング）: ${p.purpose}`,
      `  - 初期値: parts ${p.parts} / features ${JSON.stringify(p.features)} / ui ${JSON.stringify(p.ui)}`,
      ...(p.note === undefined ? [] : [`  - ${p.note}`]),
    ].join('\n'),
  ).join('\n');
}
