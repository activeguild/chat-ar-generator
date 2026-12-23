import type { ImageTrackingPart } from '../imageTracking/config';

type Explained = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' }>;
type Info = NonNullable<Explained['info']>;
type Kept = { part: Explained; info: Info };

const canExplain = (part: ImageTrackingPart): part is Explained =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text';

/** 同じ部品とみなす中身。色・大きさ・場所などは、直しても同じ部品 */
function contentOf(part: Explained): string {
  if (part.type === 'shape') return `shape ${part.shape}`;
  return part.type === 'text' ? `text ${part.text}` : `image ${part.file}`;
}

const samePlace = (a: Explained, b: Explained) => a.x === b.x && a.y === b.y && a.z === b.z;
const sameContent = (a: Explained, b: Explained) => contentOf(a) === contentOf(b);
const sameInfo = (a: Info, b: Info) => a.heading === b.heading && a.text === b.text;
const headings = (list: Kept[]) => list.map(({ info }) => info.heading).join('・');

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
  const written = after.flatMap((part) => (part.info ? [part.info] : []));
  const waiting = before.flatMap((part) =>
    // 書かれた説明と同じものは、その部品へ写したとみなす
    part.info && !written.some((info) => sameInfo(info, part.info as Info))
      ? [{ part, info: part.info }]
      : [],
  );
  const given = new Map<ImageTrackingPart, Kept>();
  const open = (part: Explained) => part.info === undefined && !given.has(part);
  /** 並びの順で何番目の同じ部品か。数が変わっていたら、順番では決められない */
  const inOrder = (a: Explained, b: Explained) => {
    const [from, to] = [before, after].map((list) => list.filter((p) => sameContent(p, a)));
    return from?.length === to?.length && from?.indexOf(a) === to?.indexOf(b);
  };
  const rules = [
    (a: Explained, b: Explained) => sameContent(a, b) && samePlace(a, b),
    (a: Explained, b: Explained) => a.type === b.type && samePlace(a, b),
    (a: Explained, b: Explained) => sameContent(a, b) && inOrder(a, b),
  ];
  const kept = new Set<Kept>();
  for (const rule of rules) {
    for (const item of waiting) {
      const found = kept.has(item)
        ? undefined
        : after.find((part) => open(part) && rule(item.part, part));
      if (found === undefined) continue;
      given.set(found, item);
      kept.add(item);
    }
  }
  const lost = waiting.filter(
    (item) => !kept.has(item) && after.some((p) => open(p) && sameContent(item.part, p)),
  );
  const parts = next.map((part) => {
    const info = given.get(part)?.info;
    if (info !== undefined) return { ...part, info } as ImageTrackingPart;
    if (!canExplain(part) || part.info !== null) return part;
    const { info: _, ...rest } = part;
    return rest as ImageTrackingPart;
  });
  const names = headings(waiting.filter((item) => kept.has(item)));
  const notice =
    (names === ''
      ? ''
      : `parts の info は書かれていなかったので、前の説明を残しました（${names}）。やめるときは、その部品の info に null を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明（${headings(lost)}）は、どの部品のものか決められないので外れました。残すときは、その部品に info を書いて、もう一度書き出してください。`);
  return { parts, notice };
}
