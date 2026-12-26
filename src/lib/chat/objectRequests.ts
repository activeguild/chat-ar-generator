import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, OBJECT_SCALE } from '../ar360/config';
import { SHAPE_NAMES } from '../ar360/shapeNames';
import {
  type ImageTrackingConfig,
  type ImageTrackingPart,
  PART_SIZE,
} from '../imageTracking/config';
import { PART_NAMES, partWords } from '../imageTracking/editing';
import type { NextRequest } from './nextRequests';
import { canMove } from './partMotion';

/** 物を順番で指す文を、別の所で書き出し直した後に送ったとき */
export const STALE_OBJECT =
  '送る前に AR が変わり、「3 番目」のような指し方が別の物になっているかもしれません。入力欄を空にして、直したい物をもう一度押してください';

/** 「3 番目の物」「3 番目の部品」のように、順番で指しているか（書き直した空白・全角の数字も） */
export function pointsByOrder(text: string): boolean {
  return /[\d０-９]\s*番目\s*の\s*(物|部品)/.test(text);
}

type Rule = [wanted: boolean, label: string, text: string];
type Asked = { title: string; requests: NextRequest[] };

/** 名前（ラベル・書いてある言葉）があれば名前で、無ければ順番と種類で呼ぶ。it は文の中での指し方 */
function pointAt(words: string, order: string, kind: string) {
  const named = words.trim() !== '';
  const name = named ? `「${words}」` : `${order}（${kind}）`;
  // 同じ名前の物があっても 1 つに決まるよう、文には順番も書く
  return { named, name, it: named ? `${name}（${order}）` : name };
}

const asked = (name: string, rules: Rule[]): Asked => ({
  title: `${name}を直す`,
  requests: rules.filter(([wanted]) => wanted).map(([, label, text]) => ({ label, text })),
});

const infoRule = (it: string, info: unknown): Rule =>
  info
    ? [true, '説明を変える', `${it}を押すと出る説明を変えたいです。伝えたいことは、`]
    : [true, '説明を付ける', `${it}を押すと、説明が出るようにしてください。伝えたいことは、`];

const colorRule = (it: string): Rule => [
  true,
  '色を変える',
  `${it}の色を変えたいです。合う色の候補を見せてください。`,
];
const shapeRule = (it: string): Rule => [
  true,
  '形を変える',
  `${it}の形を変えたいです。合う形の候補を見せてください。`,
];
const sizeRules = (
  it: string,
  size: number,
  { min, max }: { min: number; max: number },
): Rule[] => [
  [size < max, '大きくする', `${it}を、いまより大きくしてください。`],
  [size > min, '小さくする', `${it}を、いまより小さくしてください。`],
];
const motionRule = (it: string): Rule => [
  true,
  '動きを変える',
  `${it}の揺れ方を変えたいです。合う動きの候補を見せてください。`,
];

/** プレビューで押した物・部品の頼み方。まだ設定が無い・何も指していない番号なら null */
export function objectRequests(config: ArConfig | null, index: unknown): Asked | null {
  if (config === null || typeof index !== 'number') return null;
  return isImageTracking(config) ? partRequests(config, index) : ar360Requests(config, index);
}

/** 360 度の物（docs/specs/chat-point-object.md） */
function ar360Requests({ objects, features }: Ar360Config, index: number): Asked | null {
  const object = objects[index];
  if (object === undefined) return null;
  const { label, info, scale = 1 } = object;
  const { named, name, it } = pointAt(label, `${index + 1} 番目の物`, SHAPE_NAMES[object.shape]);
  // 見つけるゲームには、はずれでない物が 1 つは要る
  const lastTarget =
    features.findGame && !object.decoy && objects.every((o) => o === object || o.decoy);
  return asked(name, [
    colorRule(it),
    shapeRule(it),
    ...sizeRules(it, scale, OBJECT_SCALE),
    motionRule(it),
    named
      ? [true, '名前を変える', `${it}の名前を変えたいです。新しい名前は、`]
      : [true, '名前を付ける', `${it}に、名前を付けたいです。名前は、`],
    infoRule(it, info),
    [
      objects.length > 1 && !lastTarget,
      'この物を消す',
      `${it}を消してください。ほかの物はそのままにしてください。`,
    ],
  ]);
}

type ShownPart = Exclude<ImageTrackingPart, { type: 'narration' }>;

/** その種類の部品だけにできる、中身の直し方 */
function contentRules(part: ShownPart, it: string): Rule[] {
  const swap = (what: string): Rule => [
    true,
    `${what}を差し替える`,
    `${it}を、別の${what}に差し替えたいです。`,
  ];
  const words: Rule = [true, '文字を変える', `${it}の文字を変えたいです。新しい文字は、`];
  const url: Rule = [true, 'リンク先を変える', `${it}のリンク先を変えたいです。新しい URL は、`];
  switch (part.type) {
    case 'video':
      return [swap('動画')];
    case 'image':
      return [swap('画像')];
    case 'shape':
      return [colorRule(it), shapeRule(it)];
    case 'text':
      return [words, colorRule(it)];
    case 'card':
      return [
        [true, '文を変える', `${it}の見出しと文を変えたいです。新しい内容は、`],
        colorRule(it),
        ...(part.links.length > 0 ? [url] : []),
      ];
    case 'character':
      return part.media === 'greenScreen'
        ? [swap('動画')]
        : [[true, 'せりふを変える', `${it}のせりふを変えたいです。新しいせりふは、`], swap('画像')];
    case 'link':
      return [words, url, colorRule(it)];
    case 'slides':
      return [[true, 'ページを変える', `${it}のページを足したり、差し替えたりしたいです。`]];
  }
}

/** 画像トラッキングの部品（docs/specs/chat-point-part.md） */
function partRequests({ parts }: ImageTrackingConfig, index: number): Asked | null {
  const part = parts[index];
  // ナレーションは画面に出ないので押せない
  if (part === undefined || part.type === 'narration') return null;
  const kind = part.type === 'shape' ? SHAPE_NAMES[part.shape] : PART_NAMES[part.type];
  const { name, it } = pointAt(partWords(part), `${index + 1} 番目の部品`, kind);
  // 画像全体に重ねた動画は、置き場所と大きさがかざす画像で決まる
  const placed = part.type !== 'video' || !part.fitImage;
  const others = parts.filter((p) => p !== part);
  // 動画が無くなると「動画の後に出す」は書けない（設定の検証で断られる）
  const waiting = part.type === 'video' && others.some((p) => p.afterVideo);
  const rest = waiting
    ? '動画の後に出していた部品は、すぐに出るようにしてください。'
    : 'ほかの部品はそのままにしてください。';
  return asked(name, [
    ...contentRules(part, it),
    ...(placed ? sizeRules(it, part.size, PART_SIZE) : []),
    [
      placed,
      '場所を変える',
      `${it}の場所を変えたいです。かざす画像のどこに置くか、候補を見せてください。`,
    ],
    ...(canMove(part) ? [motionRule(it)] : []),
    [
      true,
      '登場のしかたを変える',
      `${it}の登場のしかたを変えたいです。合う登場のしかたの候補を見せてください。`,
    ],
    ...(part.type === 'shape' || part.type === 'image' || part.type === 'text'
      ? [infoRule(it, part.info)]
      : []),
    [
      others.some((p) => p.type !== 'narration'),
      'この部品を消す',
      `${it}を消してください。${rest}`,
    ],
  ]);
}
