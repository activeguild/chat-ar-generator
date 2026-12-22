import type { ArConfig } from '../ar/config';
import { sameConfig } from '../ar360/editing';

/** 戻せる回数の上限（docs/specs/editor-undo.md の R6） */
const MAX_STEPS = 100;
/** 同じ欄を続けて直した分をまとめる間隔（ミリ秒。R4） */
const MERGE_MS = 1000;

/** 編集中の設定と、そのとき選んでいたもの（S は編集画面ごとの選択の形） */
type Snapshot<S> = { config: ArConfig; selection: S };

export type EditHistory<S> = {
  /** 古い順。最後が 1 つ前 */
  past: Snapshot<S>[];
  present: Snapshot<S>;
  /** 近い順。最初が次にやり直す分 */
  future: Snapshot<S>[];
  /** 続けて直したらまとめる欄と、最後に直した時刻。まとめないときは null */
  last: { place: string; at: number } | null;
};

export type EditAction<S> =
  /** at は直した時刻（performance.now()） */
  | { type: 'change'; config: ArConfig; at: number }
  | { type: 'select'; selection: S }
  | { type: 'undo' }
  | { type: 'redo' };

const isContainer = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isField = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' || value === undefined;

/** 変わった欄の場所。ON/OFF や、足す・消すなど形の変わる直し方が混ざっていれば null */
function changedFields(before: unknown, after: unknown, path: string[]): string[][] | null {
  if (Object.is(before, after)) return [];
  if (isContainer(before) && isContainer(after)) {
    if (Array.isArray(before) && before.length !== (after as unknown as unknown[]).length) {
      return null;
    }
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const found: string[][] = [];
    for (const key of keys) {
      const fields = changedFields(before[key], after[key], [...path, key]);
      if (fields === null) return null;
      found.push(...fields);
    }
    return found;
  }
  return isField(before) && isField(after) ? [path] : null;
}

/**
 * 続けて直した分をまとめる目印。文字・数・色・選択肢を直した欄の場所（位置のように、1 つの物の複数の欄を
 * 一度に直したらその物の場所）。ON/OFF・足す・消す・並べ替えなど、1 つずつ戻すものは null
 */
export function changePlace(before: ArConfig, after: ArConfig): string | null {
  const fields = changedFields(before, after, []);
  const first = fields?.[0];
  if (fields === null || first === undefined) return null;
  const differs = first.findIndex((key, i) => fields.some((field) => field[i] !== key));
  const common = differs === -1 ? first : first.slice(0, differs);
  if (common.length === 0) return null;
  // 並びの中の 2 つ以上が一度に変わるのは並べ替え
  const at = common.reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], after);
  return Array.isArray(at) ? null : common.join('.');
}

export function startHistory<S>(config: ArConfig, selection: S): EditHistory<S> {
  return { past: [], present: { config, selection }, future: [], last: null };
}

export const canUndo = (history: EditHistory<unknown>) => history.past.length > 0;
export const canRedo = (history: EditHistory<unknown>) => history.future.length > 0;

function changed<S>(history: EditHistory<S>, config: ArConfig, at: number): EditHistory<S> {
  const { past, present, last } = history;
  const next = { config, selection: present.selection };
  if (sameConfig(config, present.config)) return { ...history, present: next };
  const place = changePlace(present.config, config);
  const merge = place !== null && last?.place === place && at - last.at <= MERGE_MS;
  const steps = merge ? past : [...past, present].slice(-MAX_STEPS);
  // 続けて打って直す前の値に戻ったら、押しても何も起きない 1 回分になるので外す
  if (merge && sameConfig((steps[steps.length - 1] as Snapshot<S>).config, config)) {
    return { past: steps.slice(0, -1), present: next, future: [], last: null };
  }
  return { past: steps, present: next, future: [], last: place === null ? null : { place, at } };
}

/** 編集画面の取り消しの履歴（docs/specs/editor-undo.md） */
export function editHistory<S>(history: EditHistory<S>, action: EditAction<S>): EditHistory<S> {
  const { past, present, future } = history;
  switch (action.type) {
    case 'change':
      return changed(history, action.config, action.at);
    case 'select':
      return { ...history, present: { ...present, selection: action.selection } };
    case 'undo': {
      const before = past[past.length - 1];
      if (before === undefined) return history;
      return {
        past: past.slice(0, -1),
        present: before,
        future: [present, ...future],
        last: null,
      };
    }
    case 'redo': {
      const [after, ...rest] = future;
      if (after === undefined) return history;
      return { past: [...past, present], present: after, future: rest, last: null };
    }
  }
}

type HistoryKey = Pick<
  KeyboardEvent,
  'key' | 'keyCode' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'isComposing'
>;

/** 元に戻す・やり直すのキーか（Ctrl+Z / ⌘Z、Ctrl+Shift+Z / ⌘⇧Z、Ctrl+Y） */
export function historyKey(event: HistoryKey): 'undo' | 'redo' | null {
  // 日本語入力の変換中のキーは変換の操作（Safari は isComposing が付かず keyCode だけが 229 になることがある）
  if (event.isComposing || event.keyCode === 229) return null;
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  // ⌘Y は Mac のブラウザの履歴の画面
  return key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey ? 'redo' : null;
}
