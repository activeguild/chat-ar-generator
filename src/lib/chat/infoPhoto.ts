import type { Info } from '../ar360/config';

type HasInfo = { info?: Info | null };

/** 説明を付けられない種類の部品もあるので、その分は説明なしとみなす */
const infoOf = (item: object) => ('info' in item ? (item.info as Info | null | undefined) : null);
const infosOf = (items: object[]) => items.flatMap((item) => infoOf(item) ?? []);
const headed = (infos: Info[], heading: string) => infos.filter((i) => i.heading === heading);

/**
 * Claude が説明の photo（docs/specs/info-photo.md）を省いた書き出しに、見出しの同じ説明の前の写真を残し、残した・外れたことを
 * 伝える文を返す。見出しが 1 つずつ同じときに限る（違う題材の説明に付くと、だれも気づかないまま公開される）。
 * 空の文字（やめる）は項目ごと消す
 */
export function keepInfoPhotos<T extends object>(
  before: HasInfo[],
  after: T[],
): { items: T[]; notice: string } {
  const [old, written] = [infosOf(before), infosOf(after)];
  const kept: string[] = [];
  let open = false; // 省かれた photo のうち、前の写真の行き先だったかもしれないものがあるか
  const items = after.map((item): T => {
    const info = infoOf(item);
    if (!info || info.photo) return item;
    const { photo, ...rest } = info;
    if (photo === '') return { ...item, info: rest };
    const [from, ...others] = headed(old, info.heading);
    if (!from || others.length > 0 || headed(written, info.heading).length > 1) {
      open = true;
      return item;
    }
    if (!from.photo) return item;
    kept.push(info.heading);
    return { ...item, info: { ...info, photo: from.photo } };
  });
  const lost = open ? lostPhotos(old, written, infosOf(items)) : [];
  const notice =
    (kept.length === 0
      ? ''
      : `説明の photo は書かれていなかったので、前の写真を残しました（${kept.join('・')}）。やめるときは photo に "" を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明の写真（${lost.join('・')}）は、どの説明のものか決められないので外れました。残すときは、その説明の photo に画像の名前を書いて、もう一度書き出してください。`);
  return { items, notice };
}

/** 前の写真のうち、結果のどの説明にも無いものの見出し。同じ見出しの説明に photo が書かれたもの（やめた・替えた）は除く */
function lostPhotos(before: Info[], after: Info[], result: Info[]): string[] {
  const used = new Set(result.map(({ photo }) => photo));
  return before.flatMap(({ heading, photo }) => {
    if (!photo || used.has(photo)) return [];
    const same = headed(after, heading);
    const decided = same.length > 0 && same.every((info) => info.photo !== undefined);
    return decided ? [] : [heading];
  });
}
