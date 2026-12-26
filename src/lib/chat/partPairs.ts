import { stableJson } from '../ar360/editing';
import type { ImageTrackingPart } from '../imageTracking/config';

/** 前の設定を引き継ぐ項目（info・motion・scratch）を持てる部品 */
export type Keepable = Extract<ImageTrackingPart, { type: 'shape' | 'image' | 'text' | 'link' }>;

/** 部品の中身。これが変わった部品には、前の説明が合うとは限らない */
function contentOf(part: Keepable): string {
  if (part.type === 'link') return `link ${part.url}`;
  if (part.type === 'shape') return `shape ${part.shape}`;
  return part.type === 'text' ? `text ${part.text}` : `image ${part.file}`;
}

const sameContent = (a: Keepable, b: Keepable) => contentOf(a) === contentOf(b);
export const placeOf = ({ x, y, z }: Keepable) => stableJson({ x, y, z });
const colorOf = (part: Keepable) => (part.type === 'image' ? '' : part.color.toUpperCase());
/** 引き継ぐ項目（info・motion・scratch）のほかの設定すべて。省ける項目は、書いた既定の値と区別しない */
const settingsOf = ({ delay = 0, afterVideo = false, ...part }: Keepable) =>
  stableJson({
    ...part,
    delay,
    afterVideo,
    color: colorOf(part as Keepable),
    info: null,
    motion: null,
    scratch: null,
  });

export const alike = <T extends Keepable>(list: T[], part: Keepable) =>
  list.filter((other) => sameContent(other, part));

/** 場所と引き継ぐ項目のほかの設定 */
const lookOf = (part: Keepable) => settingsOf({ ...part, x: 0, y: 0, z: 0 });

/** まとめてずらした幅の差として許す分。等間隔の座標は 0.33・0.33・0.34 のように丸めて書かれる */
const ROUNDING = 0.02;

/**
 * 見た目が同じ部品を、並びはそのままで、まとめて同じだけずらした形か。前の場所の 1 つに別の部品が来ても
 * 設定は一致するので、「端を消して反対の端に足した」のと見分けられない
 */
function movedTogether(olds: Keepable[], news: Keepable[]): boolean {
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
 * 見分けられない。誤った部品に付くと、だれも気づかないまま公開されるので、推測しない。
 * isOmitted は、引き継ぐ項目が書かれていない部品か
 */
export function surePairs<T extends Keepable>(
  before: T[],
  after: T[],
  isOmitted: (part: T) => boolean,
): Map<T, T> {
  const pairs = new Map<T, T>();
  let changed = before;
  let rest = after;
  const pair = (a: T, b: T) => {
    pairs.set(a, b);
    changed = changed.filter((part) => part !== a);
    rest = rest.filter((part) => part !== b);
  };
  for (const a of before) {
    const sameLook = (part: Keepable) => lookOf(part) === lookOf(a);
    const news = after.filter(sameLook);
    // 数が増えたか引き継ぐ項目が書かれているなら、足した・直した部品が混ざっているので、ずらしたとはみなさない
    const onlyMoved = alike(after, a).length <= alike(before, a).length && news.every(isOmitted);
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
