import { type ArConfig, isImageTracking } from '../ar/config';
import { sameConfig, toManual } from '../ar360/editing';

/** 戻せる回数の上限（docs/specs/editor-undo.md の R6） */
const MAX_STEPS = 100;
/** 同じ欄を続けて直した分をまとめる間隔（ミリ秒。R4） */
const MERGE_MS = 1000;

/** 編集中の設定と、そのとき選んでいたもの（S は編集画面ごとの選択の形） */
export type Snapshot<S> = { config: ArConfig; selection: S };

export type EditHistory<S> = {
  /** 古い順。最後が 1 つ前 */
  past: Snapshot<S>[];
  present: Snapshot<S>;
  /** 近い順。最初が次にやり直す分 */
  future: Snapshot<S>[];
  /** 続けて直したらまとめる欄と、最後に直した時刻。まとめないときは null */
  last: { place: string; at: number } | null;
  /** 戻した・やり直した・edit で直した回数。中央のページから届いた知らせが、それより前のページのものかを見分ける */
  revision: number;
  /**
   * 次に押すキーは、LP のキャンバスの文字を打つつもりのことがある（文字の部品を押してカーソルが出るまでの間と、
   * 文字を戻した・やり直した後）。文字を打つか、どこかを触るまで true
   */
  typingNext: boolean;
};

export type EditAction<S> =
  /** at は直した時刻（performance.now()） */
  /** separate なら、続けて直しても前後とまとめず、必ず 1 回分にする（まとめて変えるボタンなど） */
  | { type: 'change'; config: ArConfig; at: number; separate?: boolean }
  | { type: 'select'; selection: S }
  /** いまの設定と選択から、次の設定と選択を作る（キーで消す・複製する）。必ず 1 回分にする。null なら何もしない */
  | { type: 'edit'; edit: (present: Snapshot<S>, typingNext: boolean) => Snapshot<S> | null }
  /** 編集画面を触った・キャンバスの文字の中でキーを押した */
  | { type: 'touch'; typingNext: boolean }
  | { type: 'undo' }
  | { type: 'redo' };

const isContainer = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isField = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' || value === undefined;

// 選択欄で選ぶ種類。選び直すと、その種類の既定の色などもまとめて入れ替わる
const KINDS = ['type', 'amount', 'media'];

/** 変わった欄の場所。ON/OFF や、足す・消すなど形の変わる直し方が混ざっていれば null */
function changedFields(before: unknown, after: unknown, path: string[]): string[][] | null {
  if (Object.is(before, after)) return [];
  // 箇条書きは 1 つの欄に行を分けて打つので、行ごとに分けない
  const name = path[path.length - 1];
  if (name === 'items') return [path];
  // 画像を外すのは「消す」で、選び直した分とまとめない
  if (name === 'file' && after === undefined) return null;
  // 景色は見本のボタンで選ぶので、続けて押しても 1 回ずつ戻す
  if (name === 'scene') return null;
  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) {
      return null;
    }
  }
  if (isContainer(after) && (isContainer(before) || before === undefined)) {
    // 無かったまとまり（向きなど）は、中の欄を足したとみなす
    const old = before ?? {};
    // クリアのメッセージの種類はチェック（ON/OFF）で切り替える
    if (name === 'completion' && old.type !== after.type) return null;
    if (!Array.isArray(after)) {
      const kind = KINDS.find((key) => key in after && old[key] !== after[key]);
      if (kind !== undefined) return [[...path, kind]];
    }
    const found: string[][] = [];
    for (const key of new Set([...Object.keys(old), ...Object.keys(after)])) {
      const fields = changedFields(old[key], after[key], [...path, key]);
      if (fields === null) return null;
      found.push(...fields);
    }
    return found;
  }
  return isField(before) && isField(after) ? [path] : null;
}

// 位置・向き・大きさは、3D ビューでは 1 つの操作で、欄で X を直しても方角と距離の両方が変わる。物ごとに 1 つの欄とみなす
const TRANSFORM =
  /^(objects\.\d+)\.(?:azimuth|distance|height|scale|rotation\..*)$|^(parts\.\d+)\.(?:x|y|z|size|tilt)$/;

/**
 * 続けて直した分をまとめる目印（直した欄の場所）。ON/OFF・足す・消す・並べ替えなど 1 つずつ戻すものと、
 * 2 つ以上の欄が一度に変わるものは null
 */
export function changePlace(before: ArConfig, after: ArConfig): string | null {
  let from = before;
  if (
    !isImageTracking(before) &&
    !isImageTracking(after) &&
    before.layout.type !== after.layout.type
  ) {
    // 型の並べ方で 1 つを動かすと、全体が「個別に指定」になる。その書き換えは動かした分に数えない
    const manual = after.layout.type === 'manual' ? toManual(before) : null;
    // 並べ方を選び直した（オブジェクトの方角・距離も入れ替わる）
    if (manual === null || sameConfig(manual, after)) return 'layout.type';
    from = manual;
  }
  const fields = changedFields(from, after, []);
  if (fields === null) return null;
  const places = new Set(
    fields.map((field) => {
      const path = field.join('.');
      const match = TRANSFORM.exec(path);
      return match === null ? path : `${match[1] ?? match[2]} の置き方`;
    }),
  );
  return places.size === 1 ? ([...places][0] as string) : null;
}

export function startHistory<S>(config: ArConfig, selection: S): EditHistory<S> {
  return {
    past: [],
    present: { config, selection },
    future: [],
    last: null,
    revision: 0,
    typingNext: false,
  };
}

export const canUndo = (history: EditHistory<unknown>) => history.past.length > 0;
export const canRedo = (history: EditHistory<unknown>) => history.future.length > 0;

function changed<S>(
  history: EditHistory<S>,
  { config, at, separate = false }: Extract<EditAction<S>, { type: 'change' }>,
): EditHistory<S> {
  const { past, present, last } = history;
  const next = { config, selection: present.selection };
  if (sameConfig(config, present.config)) return { ...history, present: next };
  const place = separate ? null : changePlace(present.config, config);
  const merge = place !== null && last?.place === place && at - last.at <= MERGE_MS;
  const steps = merge ? past : [...past, present].slice(-MAX_STEPS);
  // 続けて打って直す前の値に戻ったら、押しても何も起きない 1 回分になるので外す
  if (merge && sameConfig((steps[steps.length - 1] as Snapshot<S>).config, config)) {
    return { ...history, past: steps.slice(0, -1), present: next, future: [], last: null };
  }
  return {
    ...history,
    past: steps,
    present: next,
    future: [],
    last: place === null ? null : { place, at },
  };
}

/** LP のキャンバスで書き換えられる文字の場所（changePlace） */
const LP_TEXT = /^lp\.blocks\.\d+\.(text|items)$/;
const isTextChange = (a: ArConfig, b: ArConfig) => LP_TEXT.test(changePlace(a, b) ?? '');

/** 編集画面の取り消しの履歴（docs/specs/editor-undo.md） */
export function editHistory<S>(history: EditHistory<S>, action: EditAction<S>): EditHistory<S> {
  const { past, present, future, revision, typingNext } = history;
  switch (action.type) {
    case 'change':
      return changed(history, action);
    case 'select':
      return { ...history, present: { ...present, selection: action.selection } };
    case 'touch':
      return action.typingNext === typingNext
        ? history
        : { ...history, typingNext: action.typingNext };
    case 'edit': {
      const next = action.edit(present, typingNext);
      if (next === null) return history;
      return {
        ...history,
        past: [...past, present].slice(-MAX_STEPS),
        present: next,
        future: [],
        last: null,
        // ドラッグの途中で消すと番号がずれるので、前のページから届く「動かした」を働かせない
        revision: revision + 1,
      };
    }
    case 'undo': {
      const before = past[past.length - 1];
      if (before === undefined) return history;
      return {
        past: past.slice(0, -1),
        present: before,
        future: [present, ...future],
        last: null,
        revision: revision + 1,
        typingNext: typingNext || isTextChange(present.config, before.config),
      };
    }
    case 'redo': {
      const [after, ...rest] = future;
      if (after === undefined) return history;
      return {
        past: [...past, present],
        present: after,
        future: rest,
        last: null,
        revision: revision + 1,
        typingNext: typingNext || isTextChange(present.config, after.config),
      };
    }
  }
}

export type EditKey = Pick<
  KeyboardEvent,
  'key' | 'keyCode' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'isComposing'
>;

/** 日本語入力の変換の操作か（Safari は isComposing が付かず keyCode だけが 229 になることがある） */
export const isConverting = (event: EditKey) => event.isComposing || event.keyCode === 229;

/** 元に戻す・やり直すのキーか（Ctrl+Z / ⌘Z、Ctrl+Shift+Z / ⌘⇧Z、Ctrl+Y） */
export function historyKey(event: EditKey): 'undo' | 'redo' | null {
  if (isConverting(event)) return null;
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  // ⌘Y は Mac のブラウザの履歴の画面
  return key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey ? 'redo' : null;
}
