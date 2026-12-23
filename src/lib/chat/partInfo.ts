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
const colorOf = (part: Explained) => (part.type === 'image' ? null : part.color);
const sameLook = (a: Explained, b: Explained) => sameContent(a, b) && colorOf(a) === colorOf(b);
const sameInfo = (a: Info, b: Info) => a.heading === b.heading && a.text === b.text;
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');

/** 前の部品 → 同じとみなす後の部品。説明の無い部品も含めて組にし、説明が隣の部品へ移らないようにする */
function pairParts(before: Explained[], after: Explained[]): Map<Explained, Explained> {
  const pairs = new Map<Explained, Explained>();
  const unpaired = () => {
    const taken = new Set(pairs.values());
    return [before.filter((part) => !pairs.has(part)), after.filter((part) => !taken.has(part))];
  };
  const pairBy = (same: (a: Explained, b: Explained) => boolean) => {
    const [from = [], to = []] = unpaired();
    for (const part of from) {
      const index = to.findIndex((candidate) => same(part, candidate));
      if (index !== -1) pairs.set(part, ...(to.splice(index, 1) as [Explained]));
    }
  };
  /** 残りのうち同じものどうしを、数が変わっていなければ並びの順に組にする。変わっていたら、順番では決められない */
  const pairInOrder = (same: (a: Explained, b: Explained) => boolean) => {
    const [from = [], to = []] = unpaired();
    const count = (list: Explained[], part: Explained) =>
      list.filter((other) => same(other, part)).length;
    pairBy((a, b) => same(a, b) && count(from, a) === count(to, a));
  };
  // 色分けしたピンのように、色だけが違う同じ形があるので、色まで同じものを先に見る
  pairBy((a, b) => sameLook(a, b) && samePlace(a, b));
  pairInOrder(sameLook);
  pairBy((a, b) => sameContent(a, b) && samePlace(a, b));
  pairInOrder(sameContent);
  pairBy((a, b) => a.type === b.type && samePlace(a, b));
  return pairs;
}

/** 説明が書かれていない、組の相手も無い同じ種類の部品が残っているか（消したのではなく、決められなかった） */
function hasOpenPart(part: Explained, after: Explained[], pairs: Map<Explained, Explained>) {
  const taken = new Set(pairs.values());
  return after.some((to) => to.type === part.type && to.info === undefined && !taken.has(to));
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
    else if (hasOpenPart(part, after, pairs)) lost.push(info);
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
