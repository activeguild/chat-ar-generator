import type { Ar360Config, Info, ObjectInfo } from '../ar360/config';
import { stableJson } from '../ar360/editing';

type ObjectSpec = Ar360Config['objects'][number];

type HasInfo = { info?: ObjectInfo | null };
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');
const withLabel = (list: ObjectSpec[], label: string) => list.filter((o) => o.label === label);
/** before の説明のうち、after に無いもの。同じ文の説明は数も合わせる */
function missingInfos(before: HasInfo[], after: HasInfo[]): ObjectInfo[] {
  const left = after.map((o) => stableJson(o.info));
  return before.flatMap(({ info }) => {
    if (!info) return [];
    const index = left.indexOf(stableJson(info));
    if (index === -1) return [info];
    left.splice(index, 1);
    return [];
  });
}

/** くじ（ar360-tap-lot.md）をやめる others の null を外す。設定に残さず、くじでない説明と同じに比べる */
function withoutNull(info: ObjectInfo): ObjectInfo {
  const { others, ...single } = info;
  return others ? info : single;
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

const textOf = (info?: Info | null) => info && stableJson([info.heading, info.text]);

/**
 * 書いた説明（info）は、前の説明を写しただけか。ほかの物のくじは、見出しと文だけを写していても写しとみなす。
 * own は同じ場所の前の説明で、見出しと文がそのままでくじだけをやめた（null）のなら、写しではない
 */
function isCopied(info: ObjectInfo, before: ObjectSpec[], own: ObjectSpec['info']): boolean {
  if (own?.others && info.others === null && textOf(own) === textOf(info)) return false;
  return before.some(({ info: old }) =>
    info.others || old === own
      ? stableJson(old) === stableJson(withoutNull(info))
      : textOf(old) === textOf(info),
  );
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
  if (info && isCopied(info, before, before[index]?.info)) return false;
  // くじ（ar360-tap-lot.md）を直したのに others に触れていなければ、ほかの結果を書き忘れたのかもしれない
  if (info && info.others === undefined && before[index]?.info?.others) return false;
  const settings = settingsOf(before[index] as ObjectSpec);
  return !after.some((o, i) => o.info === undefined && (!owners[i] || settingsOf(o) === settings));
}

const LOT_LOST = 'くじだったものは、ほかの結果（others）も書いてください。';

/**
 * Claude が objects[].info（ar360-tap-info.md）を省いた書き出しに、同じ物の前の説明を残し、残した・外れたことを
 * 伝える文を返す。外れた説明は必ず知らせる（黙って消えると、Claude もユーザーも気づけない）。null（やめる）は項目ごと消す。
 * くじ（ar360-tap-lot.md）は、ほかの結果まで合わせて 1 つの説明とみなす。others だけを省いたときは、前の結果を残して知らせる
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
    if (!info) return info === null ? rest : o;
    if (info.others === undefined && old?.others) {
      keptLots.push(info);
      return { ...o, info: { ...info, others: old.others } };
    }
    return { ...o, info: withoutNull(info) };
  });
  // 自分の説明のままの物は除いて比べる（同じ文の説明がほかで外れたのを、残っていると取り違えないように）
  const others = objects.filter((o, i) => stableJson(o.info) !== stableJson(owners[i]?.info));
  const orphans = before.filter(
    (o, i) => !owners.includes(o) && !isRewritten(before, after, owners, i),
  );
  const lost = missingInfos(orphans, others);
  const notice =
    (kept.length === 0
      ? ''
      : `objects の info は書かれていなかったので、前の説明を残しました（${headings(kept)}）。やめるときは、その物の info に null を書いてください。`) +
    (keptLots.length === 0
      ? ''
      : `くじのほかの結果（info の others）は書かれていなかったので、前の結果を残しました（${headings(keptLots)}）。やめるときは、その物の info の others に null を書いてください。`) +
    (lost.length === 0
      ? ''
      : `前の説明（${headings(lost)}）は、付いていた物が無くなったか、どの物のものか決められないので外れました。残すときは、その物に info を書いて、もう一度書き出してください。${lost.some((info) => info.others) ? LOT_LOST : ''}`);
  return { objects, notice };
}

/** AR の種類を変えた書き出しで、前の説明のうち書き写されなかったものを知らせる文（無ければ空文字） */
export function lostByKind(before: HasInfo[], after: HasInfo[]): string {
  const single = (items: HasInfo[]) =>
    items.map(({ info }) => ({ info: info && { heading: info.heading, text: info.text } }));
  const lost = missingInfos(single(before), single(after));
  // くじのあるのは 360 度だけなので、前にあれば、画像トラッキングに変えた書き出し
  const lots = before.flatMap(({ info }) => (info?.others ? [info] : []));
  const notice =
    lost.length === 0
      ? ''
      : `AR の種類が変わったので、前の説明（${headings(lost)}）は残していません。残すときは、付ける物の info に書いて、もう一度書き出してください。`;
  return lots.length === 0
    ? notice
    : `${notice}画像トラッキングではくじを使えないので、前のくじ（${headings(lots)}）は、押すたびに結果が変わるものではなくなりました。ユーザーに伝えてください。`;
}
