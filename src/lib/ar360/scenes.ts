import type { UploadedImage } from '../projects/types';

type SceneSpec = {
  id: string;
  /** ユーザーに見せる名前 */
  name: string;
  /** 見えるもの（Claude が選ぶための説明） */
  view: string;
  /** 向く使いみち（Claude が選ぶための説明） */
  use: string;
};

/**
 * 背景に選べる 360 度画像（docs/specs/scene-background.md）。足すときは、ここに 1 件と、
 * assets/scenes/<id>.jpg（6144×3072）・assets/scenes/<id>-preview.jpg（同じ絵を 640×320 に縮めた、先に出す画像。
 * scene-fast-preview.md）・public/scenes/<id>.jpg（正面を切り抜いた見本。320×160）を置く
 */
export const SCENES = [
  {
    id: 'sakura-day',
    name: '桜並木',
    view: '満開の桜の並木道、青空、昼',
    use: '春・花見・入学・卒業・新生活・観光',
  },
  {
    id: 'sunflower-field',
    name: 'ひまわり畑',
    view: '地平線まで続くひまわり畑と一本道、青空に白い雲、昼',
    use: '夏・元気な雰囲気・旅行・農園・晴れた屋外の全般',
  },
  {
    id: 'beach-day',
    name: '昼の海辺',
    view: '白い砂浜と青緑の海、青空、昼',
    use: '夏・海・リゾート・旅行・飲み物',
  },
  {
    id: 'hydrangea-garden',
    name: '雨のあじさいの庭',
    view: 'あじさいの咲く日本庭園と濡れた石畳、曇り空、昼',
    use: '梅雨・雨・和の雰囲気・6 月の催し',
  },
  {
    id: 'summer-festival-night',
    name: '夏祭りの夜',
    view: '夜の神社の参道、鳥居、明かりのともった屋台、広い夜空',
    use: '夏祭り・花火大会・縁日・夜の催し・カウントダウン',
  },
  {
    id: 'autumn-garden-day',
    name: '紅葉の庭園',
    view: '赤い紅葉と池にかかる赤い橋の日本庭園、昼',
    use: '秋・紅葉・観光・和の雰囲気',
  },
  {
    id: 'halloween-garden',
    name: 'ハロウィンの館',
    view: '明かりのともる古い洋館と庭、霧、夜',
    use: 'ハロウィン・お化け屋敷・謎解き',
  },
  {
    id: 'snow-forest-dusk',
    name: '雪の森の夕暮れ',
    view: '雪の積もった森と丸太小屋、桃色の夕焼け',
    use: '冬・雪・クリスマス・スキー・屋外の冬の催し',
  },
  {
    id: 'christmas-room',
    name: 'クリスマスの部屋',
    view: '飾りの付いた暖炉のある暖かい部屋',
    use: 'クリスマス・冬の贈り物・家族の集まり',
  },
  {
    id: 'new-year-shrine',
    name: 'お正月の神社',
    view: '門松の置かれた大きな鳥居と社殿、朝',
    use: '正月・初詣・年始・合格祈願・縁起物',
  },
  {
    id: 'bamboo-path',
    name: '竹林の道',
    view: '日の差し込む竹林の小道、昼',
    use: '和の雰囲気・観光・自然・癒やし・お茶',
  },
  {
    id: 'washitsu-garden',
    name: '和室と庭園',
    view: '障子を開けた和室から見る池と石灯籠の庭、昼',
    use: '旅館・和食・茶道・伝統工芸・和の商品',
  },
  {
    id: 'above-clouds',
    name: '雲の上',
    view: '一面の雲海と、桃色から水色の空に昇る太陽',
    use: '空・夢・始まり・飛行機・広々とした幻想的な雰囲気・朝焼けや夕焼け',
  },
  {
    id: 'underwater-reef',
    name: '海の中',
    view: '日の差す青緑の海の中とサンゴ礁',
    use: '水族館・海の生き物・夏・涼しさ',
  },
  {
    id: 'magic-forest',
    name: '魔法の森',
    view: '光るきのこと大きな木の根のアーチがある、青く暗い森、夜',
    use: '妖精・ファンタジー・宝探し・冒険・夜の自然',
  },
  {
    id: 'dinosaur-jungle',
    name: '恐竜のいた時代',
    view: 'ヤシやシダの茂る原野と、煙を上げる火山、昼',
    use: '恐竜・探検・ジャングル・博物館・子ども向け',
  },
  {
    id: 'pirate-cave',
    name: '海賊の入り江',
    view: '海につながる岩の洞窟と砂浜、昼',
    use: '海賊・宝探し・冒険',
  },
  {
    id: 'ancient-ruins',
    name: '古代の遺跡',
    view: '石造りの神殿の中、たいまつの明かりと外へ続く階段',
    use: '冒険・謎解き・歴史・宝探し',
  },
  {
    id: 'candy-land',
    name: 'お菓子の国',
    view: 'お菓子でできた家と城、青空、昼',
    use: 'お菓子・子ども向け・誕生日・かわいい雰囲気',
  },
  {
    id: 'spaceship',
    name: '宇宙船の中',
    view: '宇宙船の大きな窓から見る青い地球と星空',
    use: '宇宙・星・惑星・未来・科学・SF',
  },
  {
    id: 'party-hall',
    name: 'パーティー会場',
    view: '桃色と金の風船のアーチと小さな舞台、暖かい明かりの室内',
    use: '誕生日・開店・周年・記念日・お祝い・表彰',
  },
  {
    id: 'live-stage',
    name: 'ライブの舞台',
    view: '舞台の上から見る、光るペンライトの客席と紫の照明',
    use: '音楽・ライブ・推し活・ファンの集い・発表会',
  },
  {
    id: 'flower-chapel',
    name: '花のチャペル',
    view: '白い花で飾られた明るいチャペル、大きな窓',
    use: '結婚・記念日・母の日・花・上品なお祝い',
  },
  {
    id: 'sweets-shop',
    name: 'スイーツのお店',
    view: 'ケーキとチョコレートの並ぶ、桃色の上品な店内',
    use: 'バレンタイン・ホワイトデー・洋菓子・ギフト',
  },
  {
    id: 'cafe-wood',
    name: '木のカフェ',
    view: '木のカウンターと観葉植物のある明るいカフェ',
    use: '飲食店・コーヒー・パン・新メニュー・くつろいだ雰囲気',
  },
  {
    id: 'living-room',
    name: 'リビング',
    view: '大きな窓から緑の庭が見える明るい居間',
    use: '家具・住まい・不動産・家電・暮らしの商品',
  },
  {
    id: 'toy-room',
    name: 'おもちゃの部屋',
    view: '色とりどりの積み木と棚のある子ども部屋',
    use: 'おもちゃ・子ども向け・知育・ベビー用品',
  },
  {
    id: 'showroom-future',
    name: '未来のショールーム',
    view: '青い光の輪と照明のある、黒く近未来的な展示室',
    use: '新製品・車・家電・IT・展示会・かっこいい雰囲気',
  },
  {
    id: 'gallery-white',
    name: '白いギャラリー',
    view: '何も飾られていない白い壁と床の明るい展示室',
    use: '作品・商品を主役にする展示・アート・シンプルな雰囲気・場面を選ばない用途',
  },
  {
    id: 'museum-hall',
    name: '美術館の広間',
    view: '天窓から光の入る石造りの大広間',
    use: '美術館・歴史・会社の歩み・式典・格調のある展示',
  },
  {
    id: 'starry-sky',
    name: '星空の草原',
    view: '天の川の見える満天の星空と、なだらかな草原、夜',
    use: '夜空・宇宙・星さがし・七夕・癒やし・幻想的な雰囲気・屋外の夜の全般',
  },
  {
    id: 'city-night',
    name: '街の夜景',
    view: 'ビルの明かりが続く街の夜景と広い夜空、屋上のような広い床',
    use: '夜の催し・大人っぽい雰囲気・ビール・イルミネーション・都会',
  },
  {
    id: 'harbor-night',
    name: '港の夜景',
    view: '海をはさんだ街の明かりと水面の反射、広い夜空',
    use: '花火大会・港・船・夜の観光・記念日',
  },
  {
    id: 'meadow-day',
    name: '昼の草原',
    view: '地平線まで続く芝生と遠くの木立、青空に白い雲、昼',
    use: '晴れた屋外の全般・家族・ペット・スポーツ・健康・場面を選ばない用途',
  },
  {
    id: 'beach-sunset',
    name: '夕焼けの海辺',
    view: '水平線に沈む夕日と砂浜、赤い空',
    use: '夕焼け・海・旅行・記念日・感動的な雰囲気',
  },
  {
    id: 'city-plaza-day',
    name: '昼の街の広場',
    view: '石畳の広場と街路樹、まわりにビル、青空、昼',
    use: '街なかの催し・企業の案内・新しい施設・販促・日常の雰囲気',
  },
  {
    id: 'shopping-street',
    name: '商店街',
    view: '日よけの付いた店が並ぶ通り、青空、昼',
    use: '商店街・開店・セール・地域の催し・スタンプラリー',
  },
  {
    id: 'amusement-park',
    name: '夕暮れの遊園地',
    view: '観覧車とメリーゴーラウンド、桃色と紫の夕焼け、明かり',
    use: '遊園地・子ども・お祭り・楽しい雰囲気・家族のおでかけ',
  },
  {
    id: 'classroom',
    name: '教室',
    view: '黒板と机のある明るい教室、昼',
    use: '学校・授業・クイズ・卒業・文化祭・習い事',
  },
  {
    id: 'stadium',
    name: 'スタジアム',
    view: '青い客席に囲まれた芝生のグラウンド、青空、昼',
    use: 'スポーツ・応援・大会・運動会・優勝のお祝い',
  },
] as const satisfies readonly SceneSpec[];

export type SceneId = (typeof SCENES)[number]['id'];

export const SCENE_IDS = SCENES.map((s) => s.id) as [SceneId, ...SceneId[]];

/** turn は、画像の中央から右へ何度の所を正面にするか（左は負。docs/specs/background-front.md） */
export type Background = ({ type: 'scene'; scene: SceneId } | { type: 'image'; file: string }) & {
  turn?: number | undefined;
};

/** 編集画面で、アップロードした画像から「用意した景色」へ切り替えたときの既定 */
export const DEFAULT_SCENE: SceneId = 'above-clouds';

export function sceneName(id: SceneId): string {
  return (SCENES.find((s) => s.id === id) as SceneSpec).name;
}

/** 書き出したページのフォルダでの、景色の画像の名前 */
export function sceneFile(id: SceneId): string {
  return `scene-${id}.jpg`;
}

/** 書き出したページのフォルダでの、360 度背景の画像の名前 */
export function panoramaFile(background: Background): string {
  return background.type === 'scene' ? sceneFile(background.scene) : background.file;
}

/** 書き出したページのフォルダでの、粗い景色（元の景色を読み終わるまで出す）の画像の名前 */
export function scenePreviewFile(id: SceneId): string {
  return `scene-${id}-preview.jpg`;
}

/** アップロードした画像の、粗い画像の名前（保存先と、書き出したページのフォルダで同じ） */
export function uploadPreviewFile(file: string): string {
  return `${file.replace(/\.(jpg|png)$/, '')}-preview.jpg`;
}

/** 360 度背景より先に出す粗い画像の名前。アップロードした画像では、一緒に保存したときだけある */
export function panoramaPreviewFile(
  background: Background,
  uploads: UploadedImage[] = [],
): string | undefined {
  if (background.type === 'scene') return scenePreviewFile(background.scene);
  const image = uploads.find((u) => u.file === background.file);
  return image?.preview ? uploadPreviewFile(image.file) : undefined;
}

/** Claude に渡す景色の説明（システムプロンプトに入れる） */
export function sceneGuide(): string {
  return SCENES.map((s) => `- ${s.id}（${s.name}）: ${s.view}。向く体験: ${s.use}`).join('\n');
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** 色の明るさ（0〜255）。#RRGGBB でなければ null */
function brightness(color: unknown): number | null {
  if (typeof color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(color)) return null;
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

const typeOf = (value: unknown) => (isObject(value) ? value.type : undefined);

/** 前の版にあった、色で描く背景（type "procedural"）に近い景色 */
export function nearestScene(background: Record<string, unknown>): SceneId {
  const { sky, ground, water, skyline } = background;
  const dark = (brightness(isObject(sky) ? sky.middle : null) ?? 255) < 100;
  if (typeOf(water) === 'sea') return dark ? 'harbor-night' : 'beach-day';
  if (typeOf(skyline) === 'city') return dark ? 'city-night' : 'city-plaza-day';
  if ((brightness(ground) ?? 0) > 220) return 'snow-forest-dusk';
  return dark ? 'starry-sky' : 'meadow-day';
}

/** 保存してある設定の背景が、色で描く背景なら近い景色に置き換える。それ以外はそのまま返す */
export function upgradeBackground(config: unknown): unknown {
  if (!isObject(config) || !isObject(config.background)) return config;
  if (config.background.type !== 'procedural') return config;
  return {
    ...config,
    background: { type: 'scene', scene: nearestScene(config.background) },
  };
}
