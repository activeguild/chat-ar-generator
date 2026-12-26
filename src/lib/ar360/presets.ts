import type { Ar360Config, PresetId } from './config';

type AmbientType = Exclude<NonNullable<Ar360Config['features']['ambient']>['type'], 'none'>;

/** 周囲の演出の種類ごとの既定の色（種類を選んだときの出発点） */
export const AMBIENT_DEFAULT_COLORS: Record<AmbientType, string[]> = {
  snow: ['#FFFFFF'],
  petals: ['#FFB7C5', '#FFD9E2'],
  confetti: ['#FF4A53', '#4A8FFF', '#FFD23F'],
  sparkle: ['#FFF4C2', '#9FE7FF'],
  bubbles: ['#BDEBFF', '#FFD1F0', '#FFFFFF'],
  hearts: ['#FF5C8A', '#FF9EBB'],
  leaves: ['#D9452B', '#F2994A', '#C9A227'],
  notes: ['#FFFFFF', '#FFD54A', '#7FD6FF'],
  stars: ['#FFD84D', '#FFFFFF'],
  // 白い空でも暗い空でも筋が見える、淡い青みの灰色（決定 251）
  rain: ['#C8D8E8'],
  // 紙を通した火の明かり（ambient-lantern.md の決定 7）
  lanterns: ['#FFB347', '#FF8C42', '#FFD27F'],
  butterflies: ['#FFA03C', '#4FB3FF', '#FFE27A'],
  fireflies: ['#D8FF5C', '#A8F06A', '#FFF07A'],
  shootingStars: ['#FFFFFF', '#BFE3FF', '#FFE9B0'],
  rosePetals: ['#C8193C', '#E8607F', '#F9C6D0'],
  feathers: ['#FFFFFF', '#F6EEDF', '#DCE9F7'],
  balloons: ['#E8384F', '#FFC93C', '#2F6FED'],
};

/** 花火の色を「色を選ぶ」にしたときの始めの色（紅白。docs/specs/firework-colors.md の決定 5） */
export const FIREWORK_START_COLORS = ['#E60012', '#FFFFFF'] as const;

export function ambientOf(type: AmbientType): NonNullable<Ar360Config['features']['ambient']> {
  return { type, colors: [...AMBIENT_DEFAULT_COLORS[type]], amount: 'normal' };
}

export type Preset = {
  id: PresetId;
  label: string;
  /** 合う目的（Claude が提案の理由に使う） */
  purpose: string;
  /** 元にした、世の中で運用された 360 度 AR の事例 */
  examples: string;
  features: Ar360Config['features'];
  // 型は設定のスキーマから取る（並べ方の名前を変えたら、ここで型エラーになる）
  layout: Extract<Ar360Config['layout']['type'], 'ring' | 'scatter' | 'front'>;
  ui: Ar360Config['ui'];
  /** 初期値のほかに Claude に伝えること */
  note?: string;
};

const NO_UI: Ar360Config['ui'] = {
  compass: 'none',
  viewToggle: 'bottom',
  sound: 'none',
  recenter: 'bottom',
  counter: 'none',
  reticle: false,
};

/**
 * プリセット（R24）。世の中で運用された 360 度 AR の事例を開発時に調べて型にしたもの。
 * 設定一式の出発点で、選んだ後もどの機能も ON/OFF できる
 */
export const PRESETS: Preset[] = [
  {
    id: 'showcase',
    label: 'オブジェクトを飾る',
    purpose: '周りに立体を並べて見回してもらう。商品・作品の展示、施設やテーマの紹介',
    examples: '展示会・ショールームの WebAR（周囲に商品の 3D を並べて見せる型）',
    features: {
      findGame: false,
      spatialAudio: false,
      fireworks: false,
      walking: false,
      ambient: { type: 'none' },
    },
    layout: 'ring',
    ui: { ...NO_UI, compass: 'top' },
  },
  {
    id: 'treasureHunt',
    label: '宝探し',
    purpose: '周りに隠したものを見つけて集めてもらう。回遊・スタンプラリー・子ども向けのイベント',
    examples:
      'WebAR のスタンプラリー（palan の TOBIRALLY、グランフロント大阪の UMEDA MEETS HEART など）',
    features: {
      findGame: true,
      spatialAudio: false,
      fireworks: true,
      walking: false,
      ambient: { type: 'none' },
    },
    layout: 'scatter',
    ui: { ...NO_UI, sound: 'bottom', counter: 'top', reticle: true },
    note: '全部見つけると花火が上がる',
  },
  {
    id: 'seasonal',
    label: '季節の風景',
    purpose:
      '雪・桜・シャボン玉・落ち葉などが周りを満たす季節の景色を楽しんでもらう。季節のイベント・観光・店頭の演出',
    examples: '空や周囲を季節の演出で満たす WebAR（ALDI SÜD のホリデーマーケットの空の演出など）',
    features: {
      findGame: false,
      spatialAudio: false,
      fireworks: false,
      walking: false,
      ambient: ambientOf('snow'),
    },
    layout: 'front',
    ui: { ...NO_UI },
    note: '季節を聞き、冬は snow・春は petals・夏は bubbles・秋は leaves・季節を決めないときは sparkle にする。行事は季節に読み替える（クリスマスは冬）。オブジェクトは 1〜3 個に抑える',
  },
  {
    id: 'celebration',
    label: 'お祝い',
    purpose: '紙吹雪と花火で盛り上げる。周年・記念日・キャンペーン・イベントの開幕',
    examples:
      'QR から開くと周りに風船や絵文字が現れる 360 度の WebAR（Vodafone のキャンペーンなど）',
    features: {
      findGame: false,
      spatialAudio: true,
      fireworks: true,
      walking: false,
      ambient: ambientOf('confetti'),
    },
    layout: 'ring',
    ui: { ...NO_UI, sound: 'bottom' },
    note: '空をタップすると花火が上がる',
  },
  {
    id: 'skyFireworks',
    label: '空の花火',
    purpose:
      '空に向けたスマホで花火を打ち上げて眺めてもらう。夏祭り・花火大会の代わりや前後の企画、街なか・広場の夜のイベント',
    examples:
      'スマホを空にかざすとカメラに映った空に花火が上がる WebAR（ソフトバンクの AR 花火大会など）',
    features: {
      findGame: false,
      spatialAudio: false,
      fireworks: true,
      walking: false,
      ambient: { type: 'none' },
    },
    layout: 'front',
    ui: { ...NO_UI, sound: 'bottom' },
    note: '花火が ON のときは、空をタップすると花火が上がるので、LP の文で「スマホを空に向けて、空をタップすると花火が上がる」と伝える（花火が OFF のときは LP の文で花火に触れない）。オブジェクトは 1〜3 個に抑え、背景は夜空の広い景色（harbor-night・starry-sky・summer-festival-night）を勧める',
  },
];

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k, sortKeys(v)]),
  );
}

/**
 * 新しい型かどうかを見分けるための初期値（機能・並べ方の型・体験中の画面）の表し方。
 * キーの順・色の大文字と小文字に左右されず、周囲の演出が無いものは「なし」とみなす（R25）
 */
export function initialKey(p: Preset): string {
  const ambient = p.features.ambient ?? { type: 'none' };
  const features = {
    ...p.features,
    ambient:
      ambient.type === 'none'
        ? ambient
        : { ...ambient, colors: ambient.colors.map((c) => c.toUpperCase()) },
  };
  return JSON.stringify(sortKeys([features, p.layout, p.ui]));
}

/** Claude に渡すプリセットの説明（システムプロンプトに入れる） */
export function presetGuide(): string {
  return PRESETS.map((p) =>
    [
      `- ${p.id}（${p.label}）: ${p.purpose}`,
      `  - 元にした事例: ${p.examples}`,
      `  - 初期値: features ${JSON.stringify(p.features)} / layout.type ${p.layout} / ui ${JSON.stringify(p.ui)}`,
      ...(p.note === undefined ? [] : [`  - ${p.note}`]),
    ].join('\n'),
  ).join('\n');
}
