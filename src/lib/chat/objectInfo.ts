import type { Ar360Config, Info, ObjectInfo } from '../ar360/config';
import { stableJson } from '../ar360/editing';

type ObjectSpec = Ar360Config['objects'][number];

type HasInfo = { info?: ObjectInfo | null };
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');
const withLabel = (list: ObjectSpec[], label: string) => list.filter((o) => o.label === label);
const sameText = (a?: Info | null, b?: Info | null) =>
  a?.heading === b?.heading && a?.text === b?.text;

const sameOthers = (a?: ObjectInfo | null, b?: ObjectInfo | null) =>
  stableJson(a?.others) === stableJson(b?.others);
/** 物の説明を 1 つずつにしたもの。くじは、結果の 1 つ 1 つを説明と数える */
const resultsOf = ({ info }: HasInfo): Info[] => (info ? [info, ...(info.others ?? [])] : []);

/** list から、rest と同じ見出し・文のものを、数を合わせて除いた残り */
function without(list: Info[], rest: Info[]): Info[] {
  const left = [...rest];
  return list.filter((info) => {
    const index = left.findIndex((other) => sameText(info, other));
    if (index !== -1) left.splice(index, 1);
    return index === -1;
  });
}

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
  const isCopy = (o: ObjectSpec) =>
    sameText(o.info, info) && (!info?.others || sameOthers(o.info, info));
  if (info && before.some(isCopy)) return false;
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
  // 自分の説明のままのものは除いて比べる（同じ文の説明がほかで外れたのを、残っていると取り違えないように）
  const written = objects.map((o, i) => ({
    isLot: Boolean(o.info?.others),
    results: without(resultsOf(o), resultsOf(owners[i] ?? {})),
  }));
  const orphans = before.filter((o) => !owners.includes(o));
  // くじは、わざとやめたかを推し量らず、外れた結果をそのまま知らせる
  const lots = orphans.filter((o) => o.info?.others).flatMap(resultsOf);
  const singles = orphans
    .filter((o) => !o.info?.others && !isRewritten(before, after, owners, before.indexOf(o)))
    .flatMap(resultsOf);
  // 同じ文がくじと、くじでない説明の両方にあれば、くじはくじどうし、説明は説明どうしを先に突き合わせる
  const inLots = written.flatMap((w) => (w.isLot ? w.results : []));
  const inSingles = written.flatMap((w) => (w.isLot ? [] : w.results));
  // 書き直した・ほかへ移したものも含めて、元の物から無くなった説明。書き写されていれば、くじの結果の分には数えない
  const gone = before
    .filter((o) => !o.info?.others)
    .flatMap((o) => without(resultsOf(o), resultsOf(objects[owners.indexOf(o)] ?? {})));
  const lostResults = without(without(lots, inLots), without(inSingles, gone));
  const lost = without(without(singles, inSingles), without(inLots, lots));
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
    (lostResults.length === 0
      ? ''
      : `前のくじの結果（${headings(lostResults)}）は、いまの設定から外れています。わざとやめた・書き直したのなら、このままでかまいません。残すときは、くじにする物の info の heading・text と others に書いて、もう一度書き出してください。`);
  return { objects: objects.map(withoutNullOthers), notice };
}

/** AR の種類を変えた書き出しで、前の説明のうち書き写されなかったものを知らせる文（無ければ空文字） */
export function lostByKind(before: HasInfo[], after: HasInfo[]): string {
  const singles = (items: HasInfo[]) => items.flatMap((o) => o.info ?? []);
  const lost = without(singles(before), singles(after));
  // くじのあるのは 360 度だけなので、前にあれば、画像トラッキングに変えた書き出し
  const lots = singles(before).filter((info) => info.others);
  const notice =
    lost.length === 0
      ? ''
      : `AR の種類が変わったので、前の説明（${headings(lost)}）は残していません。残すときは、付ける物の info に書いて、もう一度書き出してください。`;
  return lots.length === 0
    ? notice
    : `${notice}画像トラッキングではくじを使えないので、前のくじ（${headings(lots)}）は、押すたびに結果が変わるものではなくなりました。ユーザーに伝えてください。`;
}
