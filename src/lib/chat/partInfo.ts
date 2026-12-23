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

/**
 * 前の部品 → 同じとみなす後の部品。説明の無い部品も含めて組にし、説明が隣の部品へ移らないようにする。
 * 誤った部品に付くと、だれも気づかないまま公開される。手がかりが食い違うときは、推測せずに組にしない
 */
function pairParts(before: Explained[], after: Explained[]): Map<Explained, Explained> {
  const pairs = new Map<Explained, Explained>();
  let from = [...before];
  let to = [...after];
  const pair = (a: Explained, b: Explained) => {
    pairs.set(a, b);
    from = from.filter((part) => part !== a);
    to = to.filter((part) => part !== b);
  };
  const pairSame = (same: (a: Explained, b: Explained) => boolean) => {
    for (const a of from) {
      const b = to.find((part) => same(a, part));
      if (b) pair(a, b);
    }
  };
  pairSame((a, b) => sameLook(a, b) && samePlace(a, b));

  const unsure = new Set<Explained>();
  /** 見た目が同じ部品。いくつもあるときは、数も、動かしていない部品の並びも変わっていなければ、同じ順番のもの */
  const byLook = (a: Explained) => {
    const old = before.filter((part) => sameLook(part, a));
    const now = after.filter((part) => sameLook(part, a));
    if (old.length !== now.length) return undefined;
    // 隣の場所までまとめてずらしたのか、1 つだけ動かしたのかを決められない
    if (old.some((part, i) => pairs.has(part) && pairs.get(part) !== now[i])) unsure.add(a);
    return now[old.indexOf(a)];
  };
  const claims = from.map((a) => {
    const place = to.find((b) => sameContent(a, b) && samePlace(a, b));
    return { a, found: new Set([byLook(a), place].filter((b) => b !== undefined)) };
  });
  for (const { a, found } of claims) {
    const [b] = found;
    if (!b) continue;
    const rivals = claims.filter((claim) => claim.found.has(b));
    if (found.size === 1 && rivals.length === 1 && !unsure.has(a)) pair(a, b);
    else for (const part of [a, ...found]) unsure.add(part);
  }
  from = from.filter((part) => !unsure.has(part));
  to = to.filter((part) => !unsure.has(part));

  // 色も場所も変わった同じ中身の部品は、1 つずつのときだけ決められる
  const alone = (list: Explained[], part: Explained) =>
    list.filter((other) => sameContent(other, part)).length === 1;
  pairSame((a, b) => sameContent(a, b) && alone(from, a) && alone(to, b));
  return pairs;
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
