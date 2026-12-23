import { stableJson } from '../ar360/editing';
import type { ImageTrackingPart } from '../imageTracking/config';

type Explained = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' }>;
type Info = NonNullable<Explained['info']>;

const canExplain = (part: ImageTrackingPart): part is Explained =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text';

/** 部品の中身。色・大きさ・場所などは、直しても同じ部品とみなせる */
function contentOf(part: Explained): string {
  if (part.type === 'shape') return `shape ${part.shape}`;
  return part.type === 'text' ? `text ${part.text}` : `image ${part.file}`;
}

const samePlace = (a: Explained, b: Explained) => a.x === b.x && a.y === b.y && a.z === b.z;
const sameContent = (a: Explained, b: Explained) => contentOf(a) === contentOf(b);
const colorOf = (part: Explained) => (part.type === 'image' ? '' : part.color.toUpperCase());
const sameLook = (a: Explained, b: Explained) => sameContent(a, b) && colorOf(a) === colorOf(b);
const sameInfo = (a: Info, b: Info) => a.heading === b.heading && a.text === b.text;
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');

/** 中身の同じ部品どうしを見分ける手がかり */
const CLUES = [
  samePlace,
  (a: Explained, b: Explained) => colorOf(a) === colorOf(b),
  (a: Explained, b: Explained) => a.size === b.size,
  (a: Explained, b: Explained) => restOf(a) === restOf(b),
];
/** 傾き・動き・出し方など、ほかの設定 */
function restOf(part: Explained): string {
  return stableJson({ ...part, x: 0, y: 0, z: 0, size: 0, color: null, info: null });
}

/** a と b を組にすると、ほかの部品のほうが合う手がかりが残るか（入れ替えたのか、直したのかを決められない） */
function conflicts(a: Explained, b: Explained, from: Explained[], to: Explained[]): boolean {
  return CLUES.some(
    (same) =>
      !same(a, b) && (to.some((other) => same(a, other)) || from.some((other) => same(other, b))),
  );
}

/**
 * 前の部品 → 同じとみなす後の部品。説明の無い部品も含めて組にし、説明が隣の部品へ移らないようにする。
 * 誤った部品に付くと、だれも気づかないまま公開される。手がかりが食い違うときは、推測せずに組にしない
 */
function pairParts(before: Explained[], after: Explained[]): Map<Explained, Explained> {
  const contents = new Set(before.map(contentOf));
  return new Map(
    [...contents].flatMap((content) =>
      pairSameContent(
        before.filter((part) => contentOf(part) === content),
        after.filter((part) => contentOf(part) === content),
      ),
    ),
  );
}

/** 中身（形・文・画像）の同じ部品どうしを組にする */
function pairSameContent(before: Explained[], after: Explained[]): [Explained, Explained][] {
  const pairs = new Map<Explained, Explained>();
  let from = before;
  let to = after;
  const pair = (a: Explained, b: Explained) => {
    pairs.set(a, b);
    from = from.filter((part) => part !== a);
    to = to.filter((part) => part !== b);
  };
  for (const a of before) {
    const b = to.find((part) => CLUES.every((same) => same(a, part)));
    if (b) pair(a, b);
  }
  // 大きさなどだけを変えた部品。同じ場所に重ねた部品があると、どちらかを決められない
  const near = (a: Explained, b: Explained) => sameLook(a, b) && samePlace(a, b);
  const [olds, news] = [from, to];
  for (const a of olds) {
    const [b, ...others] = news.filter((part) => near(a, part));
    const alone = others.length === 0 && olds.filter((part) => near(part, b ?? a)).length === 1;
    if (b && alone && !conflicts(a, b, olds, news)) pair(a, b);
  }

  // 残りは、並びの順に組にしてよいときだけ組にする
  const steady = [...pairs].every(([a, b]) => before.indexOf(a) === after.indexOf(b));
  if (from.length === to.length && steady && inOrder(from, to)) {
    from.forEach((a, i) => {
      pairs.set(a, to[i] as Explained);
    });
  }
  return [...pairs];
}

/** 並びの順に組にすると、どの組も色か場所が同じで、手がかりが食い違わないか。1 つずつならいつも組にできる */
function inOrder(from: Explained[], to: Explained[]): boolean {
  if (from.length === 1) return true;
  return from.every((a, i) => {
    const b = to[i] as Explained;
    // 同じ場所に重ねた部品は、場所では見分けられない
    const overlaps = to.some((other) => other !== b && samePlace(a, other));
    return (sameLook(a, b) || samePlace(a, b)) && !overlaps && !conflicts(a, b, from, to);
  });
}

/**
 * 組の相手が無い説明のうち、外れたと知らせるもの。別の部品へ写したもの・null や別の説明が書かれたもの・
 * 部品ごと消したものは知らせない。書かれた 1 つで片付くのは 1 つまで
 */
function lostInfos(before: Explained[], after: Explained[], pairs: Map<Explained, Explained>) {
  const owners = new Map([...pairs].map(([a, b]) => [b, a]));
  let written = after.filter((to) => {
    const own = owners.get(to)?.info;
    return to.info !== undefined && !(to.info && own && sameInfo(to.info, own));
  });
  const settle = (list: Explained[], by: (part: Explained, to: Explained) => boolean) =>
    list.filter((part) => {
      const found = written.find((to) => by(part, to));
      written = written.filter((to) => to !== found);
      return found === undefined;
    });
  const missing = before.filter((part) => part.info && !pairs.has(part));
  const notCopied = settle(
    missing,
    (part, to) => !!to.info && sameInfo(to.info, part.info as Info),
  );
  return settle(notCopied, (part, to) => !owners.has(to) && sameLook(part, to))
    .filter((part) =>
      after.some((to) => to.type === part.type && to.info === undefined && !owners.has(to)),
    )
    .map((part) => part.info as Info);
}

/**
 * Claude が parts[].info（part-tap-info.md）を省いた書き出しに、同じ部品の前の説明を残し、残した・外れたことを伝える文を返す。
 * 部品には ID が無いので、中身・色・場所で同じ部品を探し、決められないときは付けずに知らせる。null（やめる）は項目ごと消す
 */
export function keepPartInfo(
  previous: ImageTrackingPart[] | null,
  next: ImageTrackingPart[],
): { parts: ImageTrackingPart[]; notice: string } {
  const before = (previous ?? []).filter(canExplain);
  const after = next.filter(canExplain);
  const pairs = pairParts(before, after);
  const lost = lostInfos(before, after, pairs);
  const kept = new Map<ImageTrackingPart, Info>();
  // 組の相手に null や説明が書かれていれば、それを使う
  for (const [from, to] of pairs) if (from.info && to.info === undefined) kept.set(to, from.info);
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
      : `前の説明（${headings(lost)}）は、どの部品のものか決められないので外れました。残すときは、その部品に info を書いて、もう一度書き出してください。`);
  return { parts, notice };
}
