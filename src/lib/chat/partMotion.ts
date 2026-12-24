import type { ImageTrackingPart } from '../imageTracking/config';
import { partName } from '../imageTracking/editing';

type Moving = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' | 'link' }>;

const canMove = (part: ImageTrackingPart): part is Moving =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text' || part.type === 'link';

/** 部品の中身。同じ中身なら、場所や大きさが変わっても同じ部品とみなす */
function contentOf(part: Moving): string {
  if (part.type === 'shape') return `shape ${part.shape}`;
  if (part.type === 'link') return `link ${part.url}`;
  return part.type === 'text' ? `text ${part.text}` : `image ${part.file}`;
}

/** 前と後の部品の組。中身の同じものどうしを先に、残りは種類の同じものどうしを組にする */
function groupsOf(before: Moving[], after: Moving[]): { olds: Moving[]; news: Moving[] }[] {
  const group = (olds: Moving[], news: Moving[], keyOf: (part: Moving) => string) =>
    [...new Set(olds.map(keyOf))].map((key) => ({
      olds: olds.filter((part) => keyOf(part) === key),
      news: news.filter((part) => keyOf(part) === key),
    }));
  const same = group(before, after, contentOf).filter(({ news }) => news.length > 0);
  const matched = new Set(same.flatMap(({ olds, news }) => [...olds, ...news]));
  const isLeft = (part: Moving) => !matched.has(part);
  return [...same, ...group(before.filter(isLeft), after.filter(isLeft), (part) => part.type)];
}

/**
 * Claude が parts[].motion（part-motion.md）を省いた書き出しに、同じ部品の前の動きを残し、残した・外れたことを伝える文を返す。
 * 編集画面で付けた動きが、別の頼みの書き出しで黙って消えないようにする。still（動かない）は項目ごと消す
 */
export function keepPartMotion(
  previous: ImageTrackingPart[] | null,
  next: ImageTrackingPart[],
): { parts: ImageTrackingPart[]; notice: string } {
  const all = previous ?? [];
  const kept = new Map<ImageTrackingPart, Moving['motion']>();
  const lost: string[] = [];
  for (const { olds, news } of groupsOf(all.filter(canMove), next.filter(canMove))) {
    const alike = olds.every(({ motion }) => motion === olds[0]?.motion);
    if (news.length === olds.length || (alike && news.length > 0)) {
      for (const [i, part] of news.entries()) {
        const motion = (olds[i] ?? olds[0])?.motion;
        if (part.motion === undefined && motion !== undefined) kept.set(part, motion);
      }
      continue;
    }
    for (const old of olds) {
      if (old.motion !== undefined) lost.push(partName(old, all.indexOf(old)));
    }
  }
  const names = next.flatMap((part, i) => (kept.has(part) ? [partName(part, i)] : [])).join('・');
  const parts = next.map((part) => {
    const motion = kept.get(part);
    if (motion !== undefined) return { ...part, motion } as ImageTrackingPart;
    if (!canMove(part) || part.motion !== 'still') return part;
    const { motion: _, ...rest } = part;
    return rest as ImageTrackingPart;
  });
  const notice =
    (names === ''
      ? ''
      : `parts の motion は書かれていなかったので、前の動きを残しました（${names}）。やめるときは、その部品の motion に still を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の動き（${lost.join('・')}）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に motion を書いて、もう一度書き出してください。`);
  return { parts, notice };
}
