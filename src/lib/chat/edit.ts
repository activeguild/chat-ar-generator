import { type ArConfig, isImageTracking } from '../ar/config';
import { withoutImplicitNone } from '../ar360/editing';

/** 手で編集する対象。lp = LP（開始画面）、scene = 3D（体験画面） */
export const EDIT_TARGETS = ['lp', 'scene'] as const;
export type EditTarget = (typeof EDIT_TARGETS)[number];

const LABELS: Record<EditTarget, string> = { lp: 'LP', scene: '3D' };

/** 吹き出しに出す文 */
export function editBubble(target: EditTarget): string {
  return `${LABELS[target]} を手で編集しました`;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function differing(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.filter((key) => !same(before[key], after[key]));
}

/** 変わった項目の名前。オブジェクトの項目は 1 段深く（lp.blocks など）、それ以外はその名前 */
export function changedKeys(
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): string[] {
  // 周囲の演出の「なし」・撮影ボタンの「出さない」は設定に無いのと同じ（決定 122・162）。変わったと伝えない
  const prev = (withoutImplicitNone(before) ?? {}) as Record<string, unknown>;
  const next = withoutImplicitNone(after) as Record<string, unknown>;
  return differing(prev, next).flatMap((key) => {
    const a = prev[key];
    const b = next[key];
    if (!isPlainObject(a) || !isPlainObject(b)) return [key];
    return differing(a, b).map((sub) => `${key}.${sub}`);
  });
}

const MESSAGE_START = 'ユーザーが編集画面で ';

/** editMessage で作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isEditMessage(text: string): boolean {
  return text.startsWith(MESSAGE_START);
}

/** 手で編集して確定したことを Claude に伝える文（API と Claude Code の両方の経路で使う） */
export function editMessage(
  target: EditTarget,
  before: ArConfig | null,
  after: ArConfig,
  version: number,
): string {
  const changed = changedKeys(before, after);
  const tool = isImageTracking(after) ? 'set_image_tracking_config' : 'set_ar_config';
  return (
    `${MESSAGE_START}${LABELS[target]} を手で編集し、確定しました。書き出しは済んでいます（バージョン ${version}）。` +
    `変わった項目: ${changed.length === 0 ? 'なし' : changed.join('、')}\n` +
    `いまの設定:\n${JSON.stringify(after)}\n` +
    `これからはこの設定を元に変えてください（${tool} では、手で直した項目もこのとおりに書いてください）。編集を受け取ったことを短く伝えてください。`
  );
}
