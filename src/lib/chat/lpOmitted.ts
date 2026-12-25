import { type Lp, type LpBlock, stepIcon } from '../ar360/config';

/** 省くと前の値を残す項目と、やめ方の言い方（lp-entrance.md・lp-pattern.md・lp-button-motion.md・lp-heading-mark.md） */
const KEPT = [
  { key: 'entrance', stop: '動きをやめる' },
  { key: 'pattern', stop: '模様をやめる' },
  { key: 'buttonMotion', stop: 'ボタンの動きをやめる' },
  { key: 'headingMark', stop: '見出しの飾りをやめる' },
] as const;

type StepsBlock = Extract<LpBlock, { type: 'steps' }>;
type Step = StepsBlock['steps'][number];
const isSteps = (block: LpBlock): block is StepsBlock => block.type === 'steps';

/** 書き直した流れの i 番目が、前のどの手順か。見出しで探し、見出しを変えた手順は、数が同じなら同じ順番のものとみる */
function previousStep(previous: Step[], next: Step[], i: number): Step | undefined {
  const { title } = next[i] as Step;
  const same = previous[i];
  if (same?.title === title) return same;
  const moved = previous.find((step) => step.title === title);
  if (moved || previous.length !== next.length) return moved;
  return next.some((step) => step.title === same?.title) ? undefined : same;
}

/** 流れの手順の絵（lp-step-icons.md の R7）。上から何番目の流れかで、前の流れと組にする */
function keepStepIcons(previous: Lp | null, next: Lp): { blocks: LpBlock[]; notice: string } {
  const before = (previous?.blocks ?? []).filter(isSteps);
  const kept: string[] = [];
  let order = -1;
  const blocks = next.blocks.map((block) => {
    if (!isSteps(block)) return block;
    order += 1;
    const old = before[order]?.steps ?? [];
    return {
      ...block,
      steps: block.steps.map((step, i) => {
        const match = previousStep(old, block.steps, i);
        const icon = match && stepIcon(match);
        if (step.icon !== undefined || !icon) return step;
        kept.push(`「${step.title}」の ${icon}`);
        return { ...step, icon };
      }),
    };
  });
  return {
    blocks,
    notice:
      kept.length === 0
        ? ''
        : `流れ（steps）の手順の icon（${kept.join('・')}）は書かれていなかったので、前の値を残しました。絵をやめるときは、その手順の icon に "none" を書いてください。`,
  };
}

/**
 * Claude が LP の動き・模様・ボタンの動き・見出しの飾り・流れの手順の絵を省いた書き出しに前の値を残し、残したことを Claude に伝える文を返す。
 * LP は AR の種類を変えても引き継ぐので、どちらの種類の書き出しにも使う
 */
export function keepLpOmitted(previous: Lp | null, next: Lp): { lp: Lp; notice: string } {
  const kept = KEPT.filter(
    ({ key }) => next[key] === undefined && (previous?.[key] ?? 'none') !== 'none',
  );
  const { blocks, notice } = keepStepIcons(previous, next);
  return {
    lp: Object.assign({}, next, { blocks }, ...kept.map(({ key }) => ({ [key]: previous?.[key] }))),
    notice: `${kept
      .map(
        ({ key, stop }) =>
          `lp.${key}（${previous?.[key]}）は書かれていなかったので、前の値を残しました。${stop}ときは lp.${key} に "none" を書いてください。`,
      )
      .join('')}${notice}`,
  };
}
