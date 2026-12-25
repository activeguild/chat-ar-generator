import { type ArConfig, isImageTracking } from '../ar/config';
import { OBJECT_SCALE } from '../ar360/config';
import { SHAPE_NAMES } from '../ar360/shapeNames';
import type { NextRequest } from './nextRequests';

/** 物を順番で指す文を、別の所で書き出し直した後に送ったとき */
export const STALE_OBJECT =
  '送る前に AR が変わり、「3 番目の物」のような指し方が別の物になっているかもしれません。入力欄を空にして、直したい物をもう一度押してください';

/** 「3 番目の物」のように、順番で物を指しているか（書き直した空白・全角の数字も） */
export function pointsByOrder(text: string): boolean {
  return /[\d０-９]\s*番目\s*の\s*物/.test(text);
}

/** プレビューで押した物の頼み方（docs/specs/chat-point-object.md）。まだ設定が無い・物を指していない番号なら null */
export function objectRequests(
  config: ArConfig | null,
  index: unknown,
): { title: string; requests: NextRequest[] } | null {
  if (config === null || isImageTracking(config) || typeof index !== 'number') return null;
  const { objects } = config;
  const object = objects[index];
  if (object === undefined) return null;
  const { label, info, scale = 1 } = object;
  const named = label.trim() !== '';
  const order = `${index + 1} 番目の物`;
  const name = named ? `「${label}」` : `${order}（${SHAPE_NAMES[object.shape]}）`;
  // 同じ名前の物があっても 1 つに決まるよう、文には順番も書く
  const it = named ? `${name}（${order}）` : name;
  // 見つけるゲームには、はずれでない物が 1 つは要る
  const lastTarget =
    config.features.findGame && !object.decoy && objects.every((o) => o === object || o.decoy);
  const rules: [wanted: boolean, label: string, text: string][] = [
    [true, '色を変える', `${it}の色を変えたいです。合う色の候補を見せてください。`],
    [true, '形を変える', `${it}の形を変えたいです。合う形の候補を見せてください。`],
    [scale < OBJECT_SCALE.max, '大きくする', `${it}を、いまより大きくしてください。`],
    [scale > OBJECT_SCALE.min, '小さくする', `${it}を、いまより小さくしてください。`],
    [true, '動きを変える', `${it}の揺れ方を変えたいです。合う動きの候補を見せてください。`],
    named
      ? [true, '名前を変える', `${it}の名前を変えたいです。新しい名前は、`]
      : [true, '名前を付ける', `${it}に、名前を付けたいです。名前は、`],
    info
      ? [true, '説明を変える', `${it}を押すと出る説明を変えたいです。伝えたいことは、`]
      : [true, '説明を付ける', `${it}を押すと、説明が出るようにしてください。伝えたいことは、`],
    [
      objects.length > 1 && !lastTarget,
      'この物を消す',
      `${it}を消してください。ほかの物はそのままにしてください。`,
    ],
  ];
  return {
    title: `${name}を直す`,
    requests: rules.filter(([wanted]) => wanted).map(([, label, text]) => ({ label, text })),
  };
}
