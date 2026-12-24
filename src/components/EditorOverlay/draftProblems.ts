import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { stableJson } from '../../lib/ar360/editing';
import type { EditTarget } from '../../lib/chat/edit';
import { partName } from '../../lib/imageTracking/editing';
import { BLOCK_NAMES } from '../LpLayers/LpLayers';
import {
  PARTS_SECTION_NAMES,
  type PartsSection,
  type PartsSelection,
} from '../PartsHierarchy/PartsHierarchy';
import {
  objectName,
  type SceneSection,
  type SceneSelection,
  SECTION_NAMES,
} from '../SceneHierarchy/SceneHierarchy';

/** 編集画面で開く先。編集画面ごとに 1 つだけを使う */
export type ProblemSelection =
  { block: number | null } | { scene: SceneSelection | null } | { part: PartsSelection | null };

type Place = { name: string; selection: ProblemSelection };

/** 確定する前に直す所。開く先が決まらない誤りは name と selection が null */
export type DraftProblem = { reasons: string[] } & (Place | { name: null; selection: null });

function placeOf(target: EditTarget, config: ArConfig, path: string): Place | null {
  const [top = '', second, third] = path.split('.');
  if (target === 'lp') {
    if (top !== 'lp') return null;
    if (second !== 'blocks' || third === undefined) {
      return { name: 'ページ全体', selection: { block: null } };
    }
    const block = config.lp.blocks[Number(third)];
    if (block === undefined) return null;
    return {
      name: `${Number(third) + 1} 番目: ${BLOCK_NAMES[block.type]}`,
      selection: { block: Number(third) },
    };
  }
  const index = Number(second);
  if (isImageTracking(config)) {
    if (top === 'parts') {
      const part = config.parts[index];
      if (part === undefined) return null;
      return { name: partName(part, index), selection: { part: { kind: 'part', index } } };
    }
    if (!Object.hasOwn(PARTS_SECTION_NAMES, top)) return null;
    const section = top as PartsSection;
    return {
      name: PARTS_SECTION_NAMES[section],
      selection: { part: { kind: 'section', section } },
    };
  }
  if (top === 'objects') {
    const object = config.objects[index];
    if (object === undefined) return null;
    return { name: objectName(object, index), selection: { scene: { kind: 'object', index } } };
  }
  if (!Object.hasOwn(SECTION_NAMES, top)) return null;
  const section = top as SceneSection;
  return { name: SECTION_NAMES[section], selection: { scene: { kind: 'section', section } } };
}

/** 編集中の設定の誤り（draftErrors）を、編集画面で開ける所ごとにまとめる */
export function draftProblems(
  target: EditTarget,
  config: ArConfig,
  errors: string[],
): DraftProblem[] {
  const problems: DraftProblem[] = [];
  for (const error of errors) {
    // 画像などの誤りは、項目名の付かない文のまま届く
    const [, path = '', reason = error] = /^([\w.]+): (.+)$/s.exec(error) ?? [];
    const place = placeOf(target, config, path);
    if (place === null) {
      const known = problems.some((p) => p.name === null && p.reasons.includes(reason));
      if (!known) problems.push({ name: null, selection: null, reasons: [reason] });
      continue;
    }
    const same = problems.find((p) => isSelected(p, place.selection));
    if (same === undefined) problems.push({ ...place, reasons: [reason] });
    else if (!same.reasons.includes(reason)) same.reasons.push(reason);
  }
  return problems;
}

const isSelected = (problem: DraftProblem, selection: ProblemSelection) =>
  problem.selection !== null && stableJson(problem.selection) === stableJson(selection);

/** いま選んでいるものの次に開く、直す所（最後の次は最初）。開ける所が無ければ null */
export function nextProblem(
  problems: DraftProblem[],
  current: ProblemSelection,
): ProblemSelection | null {
  const places = problems.flatMap((p) => (p.selection === null ? [] : [p.selection]));
  const at = places.findIndex((p) => stableJson(p) === stableJson(current));
  return places[(at + 1) % places.length] ?? null;
}
