import type { Info } from '../ar360/config';

/** 物・部品の説明。説明を付けられない種類の部品もあるので、その分は無いものとみなす */
export const infoOf = (item: object) =>
  'info' in item ? (item.info as Info | null | undefined) : undefined;
const infosOf = (items: object[]) => items.flatMap((item) => infoOf(item) ?? []);
const headed = (infos: Info[], heading: string) => infos.filter((i) => i.heading === heading);

/** 同じ物・部品とみなせるか。ID が無いので、種類と名前（ラベル）で見る。名前が無ければ並びも見る */
function isSame(a: object, b: object, sameIndex: boolean): boolean {
  const [one, other] = [a, b] as { type?: string; label?: string }[];
  const alike = one?.type === other?.type && one?.label === other?.label;
  return alike && (sameIndex || Boolean(one?.label));
}

/**
 * Claude が説明の photo（docs/specs/info-photo.md）を省いた書き出しに、見出しの同じ説明の前の写真を残し、残した・外れたことを
 * 伝える文を返す。見出しが 1 つずつ同じときに限る（違う題材の説明に付くと、だれも気づかないまま公開される）。
 * 空の文字（やめる）は項目ごと消す。
 * written は Claude の書いたまま、after はそこへ省かれた説明を写真ごと戻したもの（keepObjectInfo・keepPartInfo の結果）。
 * 戻した後で数えないと、戻した説明の写真を外れたとみなしたり、ほかの物の説明に付けたりする
 */
export function keepInfoPhotos<T extends object>(
  before: object[],
  written: object[],
  after: T[],
): { items: T[]; notice: string } {
  const [old, now] = [infosOf(before), infosOf(after)];
  const kept: string[] = [];
  let open = false; // 省かれた photo のうち、前の写真の行き先だったかもしれないものがあるか
  const items = after.map((item): T => {
    const info = infoOf(item);
    if (!info || info.photo) return item;
    const { photo, ...rest } = info;
    if (photo === '') return { ...item, info: rest };
    const [from, ...others] = headed(old, info.heading);
    if (!from || others.length > 0 || headed(now, info.heading).length > 1) {
      open = true;
      return item;
    }
    if (!from.photo) return item;
    kept.push(info.heading);
    return { ...item, info: { ...info, photo: from.photo } };
  });
  // null で説明ごとやめた物の写真は、外れたのではない（知らせると、Claude が書き戻す）
  const stopped = (item: object, i: number) =>
    written.some((to, j) => infoOf(to) === null && isSame(item, to, i === j));
  const candidates = infosOf(before.filter((item, i) => !stopped(item, i)));
  const lost = open ? lostPhotos(candidates, now, infosOf(items)) : [];
  const notice =
    (kept.length === 0
      ? ''
      : `説明の photo は書かれていなかったので、前の写真を残しました（${kept.join('・')}）。やめるときは photo に "" を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明の写真（${lost.join('・')}）は、どの説明のものか決められないので外れました。残すときは、その説明の photo に画像の名前を書いて、もう一度書き出してください。`);
  return { items, notice };
}

/**
 * 前の写真のうち、結果のどの説明にも無いものの見出し。同じ写真を使う説明がほかにもあるときに見落とさないよう、
 * 見出しも同じものから 1 つずつ組にする。同じ見出しの説明に photo が書かれたもの（やめた・替えた）は除く
 */
function lostPhotos(before: Info[], after: Info[], result: Info[]): string[] {
  const left = [...result];
  const rest = (isPair: (from: Info, to: Info) => boolean) => (from: Info) => {
    const index = left.findIndex((to) => to.photo === from.photo && isPair(from, to));
    if (index !== -1) left.splice(index, 1);
    return index === -1;
  };
  return before
    .filter(({ photo }) => Boolean(photo))
    .filter(rest((from, to) => from.heading === to.heading))
    .filter(rest(() => true))
    .filter(({ heading }) => {
      const same = headed(after, heading);
      return same.length === 0 || same.some(({ photo }) => photo === undefined);
    })
    .map(({ heading }) => heading);
}
