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

/** 前の内容に戻したときの、吹き出しに出す文 */
export function restoreBubble(version: number): string {
  return `バージョン ${version} に戻しました`;
}

const EDIT_BUBBLES = new Set(EDIT_TARGETS.map(editBubble));
const RESTORE_BUBBLE = /^バージョン \d+ に戻しました$/;

/** 前の内容に戻したことの吹き出しか */
export function isRestoreBubble(text: string): boolean {
  return RESTORE_BUBBLE.test(text);
}

/** Claude を通さずに書き出した（手で編集した・前の内容に戻した）ことの吹き出しか */
export function isEditBubble(text: string): boolean {
  return EDIT_BUBBLES.has(text) || isRestoreBubble(text);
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

const EDIT_START = 'ユーザーが編集画面で ';
const RESTORE_START = 'ユーザーが「前の内容に戻す」で、';

/** editMessage・restoreMessage で作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isEditMessage(text: string): boolean {
  return text.startsWith(EDIT_START) || text.startsWith(RESTORE_START);
}

const UNHEARD_START = '（前の知らせが届いていないかもしれないので、もう一度伝えます。';

/**
 * Claude に届かなかったかもしれない送信（lost）に、編集・戻した知らせが入っていたら、いまの設定を伝える文（無ければ null）。
 * 伝えないと、Claude が前の設定を元に書き直し、手で直した分・戻した分が消える
 */
export function unheardEdit(lost: string, config: ArConfig | null, version: number): string | null {
  if (![EDIT_START, RESTORE_START, UNHEARD_START].some((start) => lost.includes(start)))
    return null;
  return (
    `${UNHEARD_START}ユーザーは設定を手で直したか、前の内容に戻しました。書き出しは済んでいます（バージョン ${version}）。\n` +
    `いまの設定:\n${JSON.stringify(config)}\nこれからはこの設定を元に変えてください）`
  );
}

/** Claude を通さずに書き出した設定を伝える文の後半。kept は写し間違えてほしくない項目 */
function publishedNote(
  before: ArConfig | null,
  after: ArConfig,
  version: number,
  kept: string,
): string {
  const changed = changedKeys(before, after);
  const tool = isImageTracking(after) ? 'set_image_tracking_config' : 'set_ar_config';
  return (
    `書き出しは済んでいます（バージョン ${version}）。` +
    `変わった項目: ${changed.length === 0 ? 'なし' : changed.join('、')}\n` +
    `いまの設定:\n${JSON.stringify(after)}\n` +
    `これからはこの設定を元に変えてください（${tool} では、${kept}もこのとおりに書いてください）。`
  );
}

/** 手で編集して確定したことを Claude に伝える文（API と Claude Code の両方の経路で使う） */
export function editMessage(
  target: EditTarget,
  before: ArConfig | null,
  after: ArConfig,
  version: number,
): string {
  return (
    `${EDIT_START}${LABELS[target]} を手で編集し、確定しました。` +
    `${publishedNote(before, after, version, '手で直した項目')}編集を受け取ったことを短く伝えてください。`
  );
}

/** 前の内容（from の版）に戻したことを Claude に伝える文。version は戻した内容の新しい版 */
export function restoreMessage(
  from: number,
  before: ArConfig | null,
  after: ArConfig,
  version: number,
): string {
  return (
    `${RESTORE_START}バージョン ${from} の内容に戻しました。` +
    `${publishedNote(before, after, version, '戻って変わった項目')}戻したことを受け取ったと短く伝えてください。`
  );
}
