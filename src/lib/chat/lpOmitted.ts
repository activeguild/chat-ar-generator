import type { Lp } from '../ar360/config';

/** 省くと前の値を残す項目と、やめ方の言い方（lp-entrance.md・lp-pattern.md・lp-button-motion.md・lp-heading-mark.md） */
const KEPT = [
  { key: 'entrance', stop: '動きをやめる' },
  { key: 'pattern', stop: '模様をやめる' },
  { key: 'buttonMotion', stop: 'ボタンの動きをやめる' },
  { key: 'headingMark', stop: '見出しの飾りをやめる' },
] as const;

/**
 * Claude が LP の動き・模様・ボタンの動き・見出しの飾りを省いた書き出しに前の値を残し、残したことを Claude に伝える文を返す。
 * LP は AR の種類を変えても引き継ぐので、どちらの種類の書き出しにも使う
 */
export function keepLpOmitted(previous: Lp | null, next: Lp): { lp: Lp; notice: string } {
  const kept = KEPT.filter(
    ({ key }) => next[key] === undefined && (previous?.[key] ?? 'none') !== 'none',
  );
  return {
    lp: Object.assign({}, next, ...kept.map(({ key }) => ({ [key]: previous?.[key] }))),
    notice: kept
      .map(
        ({ key, stop }) =>
          `lp.${key}（${previous?.[key]}）は書かれていなかったので、前の値を残しました。${stop}ときは lp.${key} に "none" を書いてください。`,
      )
      .join(''),
  };
}
