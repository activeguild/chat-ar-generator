import type { ImageTrackingPart } from '../imageTracking/config';
import { alike, surePairs } from './partPairs';

type Explained = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' }>;
type Info = NonNullable<Explained['info']>;

const canExplain = (part: ImageTrackingPart): part is Explained =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text';

const sameInfo = (a: Info, b: Info) => a.heading === b.heading && a.text === b.text;
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');

/** 書かれた説明を、前に付けていた同じ中身の部品 */
const ownersOf = ({ info, ...part }: Explained, before: Explained[]) =>
  alike(before, part as Explained).filter((a) => info && a.info && sameInfo(a.info, info));

/**
 * 外れた説明。前にあって、結果（result）に無いものすべて。除くのは、同じ部品に null か別の説明が書かれたものと、
 * 同じ中身の残りの部品すべてに書かれたもの（省いた部品が残っていれば、その部品のものだったかもしれない）だけ
 */
function lostInfos(
  before: Explained[],
  after: Explained[],
  pairs: Map<Explained, Explained>,
  result: Info[],
): Info[] {
  const left = [...result];
  const take = (info: Info) => {
    const index = left.findIndex((other) => sameInfo(other, info));
    if (index !== -1) left.splice(index, 1);
    return index !== -1;
  };
  const explained = before.flatMap((part) => (part.info ? [{ part, info: part.info }] : []));
  // 組にできた部品のものを先に数える（同じ文の説明がほかで外れたのを、残っていると取り違えないように）
  for (const { part, info } of explained) {
    const to = pairs.get(part);
    if (to && (to.info === undefined || (to.info && sameInfo(to.info, info)))) take(info);
  }
  const taken = new Set(pairs.values());
  const rest = after.filter((part) => !taken.has(part));
  const isOpen = (to: Explained) => to.info === undefined;
  // ほかの部品の説明を写しただけのものは、書き直しではない
  const isCopied = (to: Explained) => ownersOf(to, before).length > 0;
  const missing = explained.filter(({ part, info }) => {
    const to = pairs.get(part);
    if (!to) return !take(info);
    // ほかの部品の説明が書かれ、行き先の無い部品もあれば、その部品のほうへ動いたのかもしれない
    const own = to.info === undefined || (to.info && sameInfo(to.info, info));
    return !own && isCopied(to) && alike(rest, part).some(isOpen) && !take(info);
  });
  const missingParts = missing.map(({ part }) => part);
  return missing
    .filter(({ part }) => {
      const same = alike(rest, part);
      const rewritten = same.filter((to) => !isOpen(to) && !isCopied(to));
      return same.some(isOpen) || rewritten.length < alike(missingParts, part).length;
    })
    .map(({ info }) => info);
}

/**
 * Claude が parts[].info（part-tap-info.md）を省いた書き出しに、同じ部品の前の説明を残し、残した・外れたことを伝える文を返す。
 * 外れた説明は必ず知らせる（黙って消えると、Claude もユーザーも気づけない）。null（やめる）は項目ごと消す
 */
export function keepPartInfo(
  previous: ImageTrackingPart[] | null,
  next: ImageTrackingPart[],
): { parts: ImageTrackingPart[]; notice: string } {
  const before = (previous ?? []).filter(canExplain);
  const after = next.filter(canExplain);
  const pairs = surePairs(before, after, (part) => part.info === undefined);
  const kept = new Map<ImageTrackingPart, Info>();
  for (const [from, to] of pairs) if (from.info && to.info === undefined) kept.set(to, from.info);
  const written = after.flatMap((part) => (part.info ? [part.info] : []));
  const lost = lostInfos(before, after, pairs, [...written, ...kept.values()]);
  const parts = next.map((part) => {
    const info = kept.get(part);
    if (info !== undefined) return { ...part, info } as ImageTrackingPart;
    if (!canExplain(part) || part.info !== null) return part;
    const { info: _, ...rest } = part;
    return rest as ImageTrackingPart;
  });
  const names = headings([...kept.values()]);
  const notice =
    (names === ''
      ? ''
      : `parts の info は書かれていなかったので、前の説明を残しました（${names}）。やめるときは、その部品の info に null を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明（${headings(lost)}）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に info を書いて、もう一度書き出してください。`);
  return { parts, notice };
}
