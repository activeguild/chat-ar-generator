import { type Lp, stepIcon } from '../ar360/config';

const stepsOf = (lp: Lp | null) =>
  (lp?.blocks ?? []).flatMap((block) => (block.type === 'steps' ? block.steps : []));

/**
 * 流れの手順に絵を付けた後、Claude が icon を省いた書き出しを断る理由（lp-step-icons.md の R7）。断らないときは null。
 * 前の絵を写そうとすると、見出しを変えた・並べ替えた・流れを消したときに別の手順の絵が付くので、推測せずに書かせる
 */
export function missingStepIcons(previous: Lp | null, next: Lp): string | null {
  const before = stepsOf(previous).flatMap((step) => {
    const icon = stepIcon(step);
    return icon ? [`「${step.title}」の ${icon}`] : [];
  });
  const missing = stepsOf(next).filter(({ icon }) => icon === undefined);
  if (before.length === 0 || missing.length === 0) return null;
  const titles = missing.map(({ title }) => `「${title}」`).join('・');
  return `流れ（steps）の手順 ${titles} に icon がありません。前の設定では手順に絵が付いているので（${before.join('・')}）、すべての手順に icon を書いてください。変える依頼が無ければ前の絵を書き、絵を付けない手順には "none" を書きます`;
}

/** 絵の「なし」を、絵を付ける前と同じ形（icon を持たない）にする。編集画面の「変更なし」の判定・変わった所の要約とそろえる */
export function withoutNoneIcons(lp: Lp): Lp {
  return {
    ...lp,
    blocks: lp.blocks.map((block) =>
      block.type === 'steps'
        ? {
            ...block,
            steps: block.steps.map(({ icon, ...step }) =>
              icon === undefined || icon === 'none' ? step : { ...step, icon },
            ),
          }
        : block,
    ),
  };
}
