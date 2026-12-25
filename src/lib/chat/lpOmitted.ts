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

/** flow: 上から何番目の「流れ」か、at: その中の何番目か、of: その流れの手順の数 */
type Placed = { flow: number; at: number; of: number; step: Step };
const placedSteps = (lp: Lp | null): Placed[] =>
  (lp?.blocks ?? [])
    .filter(isSteps)
    .flatMap(({ steps }, flow) => steps.map((step, at) => ({ flow, at, of: steps.length, step })));
const titled = (all: Placed[], { step }: Placed) => all.filter((p) => p.step.title === step.title);

/**
 * 書き直した手順が、前のどの手順か。決められなければ undefined（違う手順に絵を付けるより、付けないほうがよい）。
 * 見出しで探し、同じ見出しが前と同じ数だけあれば上から順に組にする。見出しを変えた手順は、同じ流れの
 * ほかの手順が動いていないときだけ、同じ場所のものとみる
 */
function previousStep(now: Placed, before: Placed[], next: Placed[]): Placed | undefined {
  const same = titled(before, now);
  if (same.length > 0) {
    const siblings = titled(next, now);
    return siblings.length === same.length ? same[siblings.indexOf(now)] : undefined;
  }
  const inPlace = (a: Placed, b: Placed) => a.flow === b.flow && a.at === b.at && a.of === b.of;
  const old = before.find((p) => inPlace(p, now));
  const stays = next.some(
    (p) =>
      p.flow === now.flow && before.some((q) => inPlace(p, q) && p.step.title === q.step.title),
  );
  return old && stays && titled(next, old).length === 0 ? old : undefined;
}

/** 流れの手順の絵（lp-step-icons.md の R7）。「なし」は、絵を付ける前と同じ形（icon を持たない）にして残す */
function keepStepIcons(previous: Lp | null, next: Lp): { blocks: LpBlock[]; notice: string } {
  const before = placedSteps(previous);
  const after = placedSteps(next);
  const found = after.map((now) => previousStep(now, before, after));
  const kept: string[] = [];
  const steps = after.map(({ step: { icon: written, ...step } }, i) => {
    const old = found[i]?.step;
    const icon = written === undefined ? old && stepIcon(old) : stepIcon({ icon: written });
    if (!icon) return step;
    if (written === undefined) kept.push(`「${step.title}」の ${icon}`);
    return { ...step, icon };
  });
  // 絵を書いていない手順で、前のどれか決められないものがあるときだけ、行き先の無い絵を知らせる（消した手順の絵は知らせない）
  const unsure = after.some(({ step }, i) => step.icon === undefined && !found[i]);
  const lost = before.flatMap((old) => {
    const icon = stepIcon(old.step);
    return unsure && icon && !found.includes(old) ? [`「${old.step.title}」の ${icon}`] : [];
  });
  const rest = [...steps];
  return {
    blocks: next.blocks.map((block) =>
      isSteps(block) ? { ...block, steps: rest.splice(0, block.steps.length) } : block,
    ),
    notice:
      (kept.length === 0
        ? ''
        : `流れ（steps）の手順の icon（${kept.join('・')}）は書かれていなかったので、前の値を残しました。絵をやめるときは、その手順の icon に "none" を書いてください。`) +
      (lost.length === 0
        ? ''
        : `前の流れ（steps）の手順の icon（${lost.join('・')}）は、いまのどの手順のものか決められないので外しました。まだ使うなら、合う手順の icon に書いてください。`),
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
