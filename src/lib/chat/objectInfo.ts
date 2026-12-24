import type { Ar360Config, Info, ObjectInfo } from '../ar360/config';
import { stableJson } from '../ar360/editing';

type ObjectSpec = Ar360Config['objects'][number];

type HasInfo = { info?: ObjectInfo | null };
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');
const withLabel = (list: ObjectSpec[], label: string) => list.filter((o) => o.label === label);
const sameText = (a?: Info | null, b?: Info | null) =>
  a?.heading === b?.heading && a?.text === b?.text;

/**
 * before の説明のうち、after に無いもの（wrote が、書いてあるとみなす条件）。同じ文の説明は数も合わせる。
 * left は、どの説明の行き先でもなかった after の説明
 */
function findMissing(
  before: HasInfo[],
  after: ObjectInfo[],
  wrote: (old: ObjectInfo, next: ObjectInfo) => boolean,
): { missing: Info[]; left: ObjectInfo[] } {
  const left = [...after];
  const missing = before.flatMap(({ info }) => {
    if (!info) return [];
    const index = left.findIndex((next) => wrote(info, next));
    if (index === -1) return [info];
    left.splice(index, 1);
    return [];
  });
  return { missing, left };
}
const infosOf = (items: HasInfo[]) => items.flatMap((o) => o.info ?? []);

const sameOthers = (a?: ObjectInfo | null, b?: ObjectInfo | null) =>
  stableJson(a?.others) === stableJson(b?.others);
/** くじを書き写したか、同じ見出しと文のまま、わざとやめたか（null） */
const wroteLot = (old: ObjectInfo, next: ObjectInfo) =>
  sameOthers(old, next) || (next.others === null && sameText(old, next));

const DEFAULTS = {
  scale: 1,
  height: 0,
  spin: true,
  glow: false,
  decoy: false,
  motion: 'float',
  rotation: { x: 0, y: 0, z: 0 },
} satisfies Partial<ObjectSpec>;
/** 説明のほかの設定すべて。省ける項目は、書いた既定の値と区別しない */
const settingsOf = ({ info: _, ...rest }: ObjectSpec) =>
  stableJson({ ...DEFAULTS, ...rest, color: rest.color.toUpperCase() });

/**
 * after の index 番目と、確かに同じだと言える前の物（無ければ undefined）。物には ID が無いので、名前（ラベル）が
 * 1 つだけ同じか、並びも設定も変わっていないときに限る。誤った物に付くと、だれも気づかないまま公開される
 */
function sameObject(
  before: ObjectSpec[],
  after: ObjectSpec[],
  index: number,
): ObjectSpec | undefined {
  const next = after[index] as ObjectSpec;
  const [named, ...others] = withLabel(before, next.label);
  if (next.label !== '' && others.length === 0 && withLabel(after, next.label).length === 1) {
    return named;
  }
  const old = before.length === after.length ? before[index] : undefined;
  return old && settingsOf(old) === settingsOf(next) ? old : undefined;
}

/**
 * 持ち主の決まらない前の物（before の index 番目）の説明を、わざとやめたか書き直したか。同じ場所の物に null か新しい説明が
 * 書かれているときに限る（知らせると、やめた説明を Claude が書き戻す）。持ち主の決まらない物か、設定の同じ物が説明を省いていれば、
 * その物へ動かして書き忘れたのかもしれないので、わざととはみなさない
 */
function isRewritten(
  before: ObjectSpec[],
  after: ObjectSpec[],
  owners: (ObjectSpec | undefined)[],
  index: number,
): boolean {
  const info = after[index]?.info;
  if (before.length !== after.length || owners[index] || info === undefined) return false;
  if (info && before.some((o) => sameText(o.info, info))) return false;
  const settings = settingsOf(before[index] as ObjectSpec);
  return !after.some((o, i) => o.info === undefined && (!owners[i] || settingsOf(o) === settings));
}

/** くじをやめる null は、設定に残さない */
function withoutNullOthers(o: ObjectSpec): ObjectSpec {
  if (o.info?.others !== null) return o;
  const { others: _, ...single } = o.info;
  return { ...o, info: single };
}

/**
 * Claude が objects[].info（ar360-tap-info.md）を省いた書き出しに、同じ物の前の説明を残し、残した・外れたことを
 * 伝える文を返す。外れた説明は必ず知らせる（黙って消えると、Claude もユーザーも気づけない）。null（やめる）は項目ごと消す。
 * info を書いてくじのほかの結果（others。ar360-tap-lot.md）だけを省いたときも同じ
 */
export function keepObjectInfo(
  before: ObjectSpec[],
  after: ObjectSpec[],
): { objects: ObjectSpec[]; notice: string } {
  const owners = after.map((_, i) => sameObject(before, after, i));
  const kept: Info[] = [];
  const keptLots: Info[] = [];
  const objects = after.map((o, i): ObjectSpec => {
    const { info, ...rest } = o;
    const old = owners[i]?.info;
    if (info === undefined && old) {
      kept.push(old);
      return { ...o, info: old };
    }
    if (info && info.others === undefined && old?.others) {
      keptLots.push(info);
      return { ...o, info: { ...info, others: old.others } };
    }
    return info === null ? rest : o;
  });
  // 自分の説明のままの物は除いて比べる（同じ文の説明がほかで外れたのを、残っていると取り違えないように）
  const moved = objects.filter((o, i) => {
    const own = owners[i]?.info;
    return !sameText(o.info, own) || (o.info?.others && !sameOthers(o.info, own));
  });
  const rewritten = before.map((_, i) => isRewritten(before, after, owners, i));
  const isOrphan = (o: ObjectSpec) => !owners.includes(o);
  // くじは、others を書いていない書き直しを、わざととはみなさない（書き忘れて、ほかの結果が黙って消えるので）
  const lots = before.filter((o, i) => {
    const next = after[i]?.info;
    return o.info?.others && isOrphan(o) && !(rewritten[i] && (!next || 'others' in next));
  });
  const { missing: lostLots, left } = findMissing(lots, infosOf(moved), wroteLot);
  const singles = before.filter((o, i) => !o.info?.others && isOrphan(o) && !rewritten[i]);
  const { missing: lost } = findMissing(singles, left, sameText);
  const notice =
    (kept.length === 0
      ? ''
      : `objects の info は書かれていなかったので、前の説明を残しました（${headings(kept)}）。やめるときは、その物の info に null を書いてください。`) +
    (keptLots.length === 0
      ? ''
      : `くじのほかの結果（info の others）は書かれていなかったので、前の結果を残しました（${headings(keptLots)}）。やめるときは、その物の info の others に null を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明（${headings(lost)}）は、付いていた物が無くなったか、どの物のものか決められないので外れました。残すときは、その物に info を書いて、もう一度書き出してください。`) +
    (lostLots.length === 0
      ? ''
      : `前のくじ（${headings(lostLots)}）は、付いていた物が無くなったか、どの物のものか決められないので、ほかの結果が外れました。残すときは、その物の info に heading・text と others を書いて、もう一度書き出してください。`);
  return { objects: objects.map(withoutNullOthers), notice };
}

/** AR の種類を変えた書き出しで、前の説明のうち書き写されなかったものを知らせる文（無ければ空文字） */
export function lostByKind(before: HasInfo[], after: HasInfo[]): string {
  const { missing: lost } = findMissing(before, infosOf(after), sameText);
  // くじのあるのは 360 度だけなので、前にあれば、画像トラッキングに変えた書き出し
  const lots = infosOf(before).filter((info) => info.others);
  const notice =
    lost.length === 0
      ? ''
      : `AR の種類が変わったので、前の説明（${headings(lost)}）は残していません。残すときは、付ける物の info に書いて、もう一度書き出してください。`;
  return lots.length === 0
    ? notice
    : `${notice}画像トラッキングではくじを使えないので、前のくじ（${headings(lots)}）のほかの結果は残していません。ユーザーに伝えてください。`;
}
