import { stableJson } from '../ar360/editing';
import type { ImageTrackingPart } from '../imageTracking/config';

type Explained = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' }>;
type Info = NonNullable<Explained['info']>;

const canExplain = (part: ImageTrackingPart): part is Explained =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text';

/** 部品の中身。これが変わった部品には、前の説明が合うとは限らない */
function contentOf(part: Explained): string {
  if (part.type === 'shape') return `shape ${part.shape}`;
  return part.type === 'text' ? `text ${part.text}` : `image ${part.file}`;
}

const sameContent = (a: Explained, b: Explained) => contentOf(a) === contentOf(b);
const sameInfo = (a: Info, b: Info) => a.heading === b.heading && a.text === b.text;
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');

const placeOf = ({ x, y, z }: Explained) => stableJson({ x, y, z });
const colorOf = (part: Explained) => (part.type === 'image' ? '' : part.color.toUpperCase());
/** 説明のほかの設定すべて。省ける項目は、書いた既定の値と区別しない */
const settingsOf = ({ delay = 0, afterVideo = false, ...part }: Explained) =>
  stableJson({ ...part, delay, afterVideo, color: colorOf(part as Explained), info: null });

const alike = (list: Explained[], part: Explained) =>
  list.filter((other) => sameContent(other, part));

/** 書かれた説明を、前に付けていた同じ中身の部品 */
const ownersOf = ({ info, ...part }: Explained, before: Explained[]) =>
  alike(before, part as Explained).filter((a) => info && a.info && sameInfo(a.info, info));

/** 場所と説明のほかの設定 */
const lookOf = (part: Explained) => settingsOf({ ...part, x: 0, y: 0, z: 0 });

/** まとめてずらした幅の差として許す分。等間隔の座標は 0.33・0.33・0.34 のように丸めて書かれる */
const ROUNDING = 0.02;

/**
 * 見た目が同じ部品を、並びはそのままで、まとめて同じだけずらした形か。前の場所の 1 つに別の部品が来ても
 * 設定は一致するので、「端を消して反対の端に足した」のと見分けられない
 */
function movedTogether(olds: Explained[], news: Explained[]): boolean {
  const gaps = olds.map((old, i) => {
    const to = news[i] ?? old;
    return { x: to.x - old.x, y: to.y - old.y, z: to.z - old.z };
  });
  const near = (a: number, b: number) => Math.abs(a - b) <= ROUNDING;
  return (
    olds.length === news.length &&
    gaps.every(
      (gap) =>
        (gap.x !== 0 || gap.y !== 0 || gap.z !== 0) &&
        gaps.every((g) => near(g.x, gap.x) && near(g.y, gap.y) && near(g.z, gap.z)),
    )
  );
}

/**
 * 前の部品と、確かに同じだと言える後の部品の組。中身のほかも変わっていないか、中身の同じ部品のうち
 * 変わったものが 1 つだけのときに限る。部品には ID が無く、2 つ以上が変わると、入れ替えたのか直したのかを
 * 見分けられない。誤った部品に付くと、だれも気づかないまま公開されるので、推測しない
 */
function surePairs(before: Explained[], after: Explained[]): Map<Explained, Explained> {
  const pairs = new Map<Explained, Explained>();
  let changed = before;
  let rest = after;
  const pair = (a: Explained, b: Explained) => {
    pairs.set(a, b);
    changed = changed.filter((part) => part !== a);
    rest = rest.filter((part) => part !== b);
  };
  for (const a of before) {
    const sameLook = (part: Explained) => lookOf(part) === lookOf(a);
    const news = after.filter(sameLook);
    // 数が増えたか説明が書かれているなら、足した・直した部品が混ざっているので、ずらしたとはみなさない
    const onlyMoved =
      alike(after, a).length <= alike(before, a).length &&
      news.every((part) => part.info === undefined);
    if (onlyMoved && movedTogether(before.filter(sameLook), news)) continue;
    const b = rest.find((part) => settingsOf(part) === settingsOf(a));
    if (b) pair(a, b);
  }
  for (const a of changed) {
    const [b, ...others] = alike(rest, a);
    if (!b || others.length > 0 || alike(changed, a).length > 1) continue;
    // 並びがずれていたら、隣の場所までまとめてずらしたのかもしれない
    const news = alike(after, a);
    const steady = alike(before, a).every((old, i) => old === a || pairs.get(old) === news[i]);
    // 形は同じ物がいくつも使われるので、場所も色も違えば、消して別の物を足したとみなす
    const related = a.type !== 'shape' || placeOf(a) === placeOf(b) || colorOf(a) === colorOf(b);
    if (steady && related) pair(a, b);
  }
  return pairs;
}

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
  const pairs = surePairs(before, after);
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
