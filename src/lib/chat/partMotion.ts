import type { ImageTrackingPart } from '../imageTracking/config';
import { partName } from '../imageTracking/editing';
import { alike, type Keepable, placeOf, surePairs } from './partPairs';

/** 出た後の動きを付けられる部品か（docs/specs/part-motion.md） */
export const canMove = (part: ImageTrackingPart): part is Keepable =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text' || part.type === 'link';

/**
 * 前の部品と同じ部品の組。文・画像・形を変えただけの部品は、同じ種類で同じ場所にあり、
 * ほかに紛らわしいものが無いときだけ組にする（注意書きなど、別に足した部品へ動きを移さない）
 */
function pairsOf(before: Keepable[], after: Keepable[]): Map<Keepable, Keepable> {
  // まとめてずらした部品は、1 つだけ動きが書かれていても組にしない（ずれた先が、隣の部品の前の場所と重なる）
  const pairs = surePairs(before, after, () => true);
  const paired = new Set(pairs.values());
  const near = (list: Keepable[], part: Keepable) =>
    list.filter((other) => other.type === part.type && placeOf(other) === placeOf(part));
  for (const old of before) {
    const [to, ...others] = near(after, old);
    if (pairs.has(old) || !to || others.length > 0 || paired.has(to)) continue;
    if (alike(after, old).length > 0 || alike(before, to).length > 0) continue;
    if (near(before, old).length === 1) pairs.set(old, to);
  }
  return pairs;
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
  const after = next.filter(canMove);
  const pairs = pairsOf(all.filter(canMove), after);
  const kept = new Map<ImageTrackingPart, Keepable['motion']>();
  for (const [from, to] of pairs) if (to.motion === undefined) kept.set(to, from.motion);
  const paired = new Set(pairs.values());
  const missing = all.filter(canMove).filter((old) => old.motion !== undefined && !pairs.has(old));
  // 同じ中身の残りの部品すべてに動きが書かれ、数も足りていれば、前の動きは書き直されたとみなす
  const isRewritten = (old: Keepable) => {
    const rest = alike(after, old).filter((part) => !paired.has(part));
    return (
      rest.length >= alike(missing, old).length && rest.every((part) => part.motion !== undefined)
    );
  };
  const lost = missing
    .filter((old) => !isRewritten(old))
    .map((old) => partName(old, all.indexOf(old)));
  const names = next.flatMap((part, i) => (kept.get(part) ? [partName(part, i)] : [])).join('・');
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
