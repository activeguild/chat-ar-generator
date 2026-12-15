import type { ImageTrackingConfig, ImageTrackingPresetId } from './config';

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
 * 画像トラッキングのプリセット（R3）。世の中で運用された事例（13 件）でよく使われ、
 * AI で組み立てやすい型を開発時に選んだもの。設定一式の出発点で、選んだ後もどの部品も足し引きできる
 */
export const IMAGE_TRACKING_PRESETS: ImageTrackingPreset[] = [
  {
    id: 'moviePoster',
    label: '動くポスター',
    purpose:
      'ポスター・パッケージにかざすと動画が重なって流れる。映画・番組・イベントの告知、商品の紹介',
    examples:
      '映画「1917」の AR ポスター、「The Patrick Star Show」の WebAR ポスター、REEL Labels の WebAR など',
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
      'シマネジェットフェスのポスター AR、Elysian Brewery のハロウィンの箱 AR、テートの作品 AR など',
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
      '鎌倉殿の13人「しゃべる肖像画ポスター」、きのこの山・たけのこの里の AR メッセージ、TIME 誌の表紙 AR など',
    parts:
      'キャラクター 1 つ（appear pop。tilt は見る向きに合わせる）。素材は透過 PNG（吹き出し 1〜3 個と声の MP3）か、グリーンバックの MP4',
    features: { fireworks: false, ambient: { type: 'none' } },
    ui: { sound: 'bottom' },
    note: '素材を聞いてから、透過 PNG なら ask_user（purpose: "lp"）、MP4 なら purpose: "video"、声は purpose: "audio" で頼む',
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
