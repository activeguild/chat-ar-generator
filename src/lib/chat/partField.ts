import type { ImageTrackingPart } from '../imageTracking/config';
import { partName } from '../imageTracking/editing';
import { alike, type Keepable, placeOf, surePairs } from './partPairs';

/**
 * 前の部品と同じ部品の組。文・画像・形を変えただけの部品は、同じ種類で同じ場所にあり、
 * ほかに紛らわしいものが無いときだけ組にする（注意書きなど、別に足した部品へ設定を移さない）
 */
function pairsOf(before: Keepable[], after: Keepable[]): Map<Keepable, Keepable> {
  // まとめてずらした部品は、1 つだけ設定が書かれていても組にしない（ずれた先が、隣の部品の前の場所と重なる）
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

type FieldRule = {
  /** 引き継ぐ項目 */
  key: 'motion' | 'scratch';
  /** その項目を付けられる部品か */
  canHave: (part: ImageTrackingPart) => part is Keepable;
  /** 「やめる」を表す値。設定には残さず、項目ごと消す */
  off: 'still' | false;
  /** 伝える文での呼び名 */
  name: string;
};

/**
 * Claude が部品の項目を省いた書き出しに、同じ部品の前の値を残し、残した・外れたことを伝える文を返す。
 * 編集画面で付けた設定が、別の頼みの書き出しで黙って消えないようにする
 */
export function keepPartField(
  { key, canHave, off, name }: FieldRule,
  previous: ImageTrackingPart[] | null,
  next: ImageTrackingPart[],
): { parts: ImageTrackingPart[]; notice: string } {
  const fieldOf = (part: Keepable): unknown =>
    ({ motion: undefined, scratch: undefined, ...part })[key];
  const all = previous ?? [];
  const before = all.filter(canHave);
  const after = next.filter(canHave);
  const pairs = pairsOf(before, after);
  const kept = new Map<ImageTrackingPart, unknown>();
  for (const [from, to] of pairs) if (fieldOf(to) === undefined) kept.set(to, fieldOf(from));
  const paired = new Set(pairs.values());
  const missing = before.filter((old) => fieldOf(old) !== undefined && !pairs.has(old));
  // 同じ中身の残りの部品すべてに値が書かれ、数も足りていれば、前の値は書き直されたとみなす
  const isRewritten = (old: Keepable) => {
    const rest = alike(after, old).filter((part) => !paired.has(part));
    return (
      rest.length >= alike(missing, old).length && rest.every((part) => fieldOf(part) !== undefined)
    );
  };
  const lost = missing
    .filter((old) => !isRewritten(old))
    .map((old) => partName(old, all.indexOf(old)));
  const names = next.flatMap((part, i) => (kept.get(part) ? [partName(part, i)] : [])).join('・');
  const parts = next.map((part) => {
    const value = kept.get(part);
    if (value !== undefined) return { ...part, [key]: value } as ImageTrackingPart;
    if (!canHave(part) || fieldOf(part) !== off) return part;
    const { [key]: _, ...rest } = part as Keepable & { [K in typeof key]?: unknown };
    return rest as ImageTrackingPart;
  });
  const notice =
    (names === ''
      ? ''
      : `parts の ${key} は書かれていなかったので、前の${name}を残しました（${names}）。やめるときは、その部品の ${key} に ${off} を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の${name}（${lost.join('・')}）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に ${key} を書いて、もう一度書き出してください。`);
  return { parts, notice };
}
