import type { Ar360Config, Info, ObjectInfo } from '../ar360/config';
import { stableJson } from '../ar360/editing';

type ObjectSpec = Ar360Config['objects'][number];

type HasInfo = { info?: ObjectInfo | null };
const headings = (list: Info[]) => list.map((info) => info.heading).join('・');
const withLabel = (list: ObjectSpec[], label: string) => list.filter((o) => o.label === label);
/** before の説明のうち、after に無いもの。同じ文の説明は数も合わせる */
function missingInfos(before: HasInfo[], after: HasInfo[]): Info[] {
  const left = after.map((o) => stableJson(o.info));
  return before.flatMap(({ info }) => {
    if (!info) return [];
    const index = left.indexOf(stableJson(info));
    if (index === -1) return [info];
    left.splice(index, 1);
    return [];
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
  if (info && before.some((o) => stableJson(o.info) === stableJson(info))) return false;
  // 見出しと文だけを写して、くじのほかの結果を書き忘れたのかもしれない
  if (info && info.others === undefined && before[index]?.info?.others) return false;
  const settings = settingsOf(before[index] as ObjectSpec);
  return !after.some((o, i) => o.info === undefined && (!owners[i] || settingsOf(o) === settings));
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
    if (!info) return info === null ? rest : o;
    const { others, ...single } = info;
    if (others === undefined && old?.others) {
      keptLots.push(info);
      return { ...o, info: { ...single, others: old.others } };
    }
    return others === null ? { ...o, info: single } : o;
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
      : `前の説明（${headings(lost)}）は、付いていた物が無くなったか、どの物のものか決められないので外れました。残すときは、その物に info を書いて、もう一度書き出してください。`);
  return { objects, notice };
}

/** AR の種類を変えた書き出しで、前の説明のうち書き写されなかったものを知らせる文（無ければ空文字） */
export function lostByKind(before: HasInfo[], after: HasInfo[]): string {
  const lost = missingInfos(before, after);
  return lost.length === 0
    ? ''
    : `AR の種類が変わったので、前の説明（${headings(lost)}）は残していません。残すときは、付ける物の info に書いて、もう一度書き出してください。`;
}
