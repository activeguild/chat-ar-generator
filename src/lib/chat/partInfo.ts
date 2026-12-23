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
  pairSame((a, b) => a.type === b.type && samePlace(a, b) && !sameContentLeft(a, to));
  return pairs;
}

/** 同じ中身の部品が残っているか */
const sameContentLeft = (part: Explained, list: Explained[]) =>
  list.some((other) => sameContent(part, other));

/**
 * 外れたことを知らせるか。説明の書かれていない、組の相手も無い同じ種類の部品が残っているとき（消したのではなく、
 * 決められなかったとき）だけ。見た目が同じ部品に null や説明が書かれていれば、その部品の説明は片付いている
 */
function shouldReport(part: Explained, after: Explained[], pairs: Map<Explained, Explained>) {
  const taken = new Set(pairs.values());
  const left = after.filter((to) => to.type === part.type && !taken.has(to));
  return (
    left.some((to) => to.info === undefined) &&
    !left.some((to) => to.info !== undefined && sameLook(to, part))
  );
}

/**
 * Claude が parts[].info（part-tap-info.md）を省いた書き出しに、同じ部品の前の説明を残し、残した・外れたことを伝える文を返す。
 * 部品には ID が無いので、中身と場所で同じ部品を探し、決められないときは付けずに知らせる。null（やめる）は項目ごと消す
 */
export function keepPartInfo(
  previous: ImageTrackingPart[] | null,
  next: ImageTrackingPart[],
): { parts: ImageTrackingPart[]; notice: string } {
  const before = (previous ?? []).filter(canExplain);
  const after = next.filter(canExplain);
  const pairs = pairParts(before, after);
  // 書かれた説明のうち、組の相手のものではないもの。別の部品へ写した説明を、外れたと数えないために使う
  const elsewhere = after.flatMap((part) => {
    const own = [...pairs].find(([, to]) => to === part)?.[0].info;
    return part.info && !(own && sameInfo(own, part.info)) ? [part.info] : [];
  });
  const kept = new Map<ImageTrackingPart, Info>();
  const lost: Info[] = [];
  for (const part of before) {
    const { info } = part;
    const to = pairs.get(part);
    // 組の相手に null や説明が書かれていれば、その部品の説明は片付いている
    if (!info || (to && to.info !== undefined)) continue;
    // 中身の同じ部品が残っていれば、ほかの部品に同じ説明が書かれていても（増やしただけなので）残す
    if (to && sameContent(part, to)) {
      kept.set(to, info);
      continue;
    }
    const copied = elsewhere.findIndex((written) => sameInfo(written, info));
    if (copied !== -1) elsewhere.splice(copied, 1);
    else if (to) kept.set(to, info);
    else if (shouldReport(part, after, pairs)) lost.push(info);
  }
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
