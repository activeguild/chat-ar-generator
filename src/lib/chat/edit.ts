import { type ArConfig, isImageTracking } from '../ar/config';
import { withoutImplicitNone } from '../ar360/editing';
import { sceneName } from '../ar360/scenes';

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

/** Claude を通さずに書き出した（手で編集した・前の内容に戻した）ことの吹き出しか */
export function isEditBubble(text: string): boolean {
  return EDIT_BUBBLES.has(text) || RESTORE_BUBBLE.test(text);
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

/**
 * 書き出しの背景が、色で描いた絵から近い景色に置き換わった（replaced）ことを Claude に伝える文。
 * ユーザーが頼んでいないのに見た目が変わるので、黙って出さない。背景も選び直していれば空文字
 */
export function replacedNotice(
  replaced: boolean,
  before: ArConfig | null,
  after: ArConfig,
): string {
  if (!replaced || before === null || isImageTracking(before) || isImageTracking(after)) return '';
  if (after.background.type !== 'scene' || !same(before.background, after.background)) return '';
  return `前の書き出しの背景は色で描いた絵でしたが、その作り方をやめたので、近い景色の「${sceneName(after.background.scene)}」に替わりました。背景の見た目が前と変わったことと、ほかの景色や自分の 360 度画像にもできることを、ユーザーに必ず伝えてください。`;
}

const EDIT_START = 'ユーザーが編集画面で ';
const RESTORE_START = 'ユーザーが「前の内容に戻す」で、';

/** editMessage・restoreMessage で作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isEditMessage(text: string): boolean {
  return text.startsWith(EDIT_START) || text.startsWith(RESTORE_START);
}

/**
 * 前の書き出しはカメラの映像から始まっていた（onCamera）が、書き出し直すと 360 度背景から始まることを Claude に伝える文。
 * 切り替えを出していない AR はカメラに替える手段も無くなるので、黙って変えない
 */
export function startNotice(onCamera: boolean, before: ArConfig | null, after: ArConfig): string {
  if (!onCamera || before === null || isImageTracking(before) || isImageTracking(after)) return '';
  const camera =
    after.ui.viewToggle === 'none'
      ? 'この AR は背景の切り替えを出していないので、カメラの映像（実際の景色）には替えられません。実際の景色に重ねたいなら背景の切り替えを出せること'
      : 'カメラの映像（実際の景色）には、体験中の「カメラ」を押すと替わること';
  return `前の書き出しは開始するとカメラの映像が出ましたが、いまは 360 度背景から始まります。そのことと、${camera}を、ユーザーに必ず伝えてください。`;
}

/** 届かなかったかもしれない送信（lost）にあった replacedNotice・startNotice の文。いまの設定に当てはまらないものは除く */
export function unheardUpgrade(lost: string, config: ArConfig | null): string {
  if (config === null) return '';
  const notices = [replacedNotice(true, config, config), startNotice(true, config, config)];
  return notices.filter((notice) => lost.includes(notice)).join('');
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
    `いまの設定:\n${JSON.stringify(config)}\n${unheardUpgrade(lost, config)}これからはこの設定を元に変えてください）`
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

/** 手で編集して確定したことを Claude に伝える文（API と Claude Code の両方の経路で使う）。notice は一緒に伝えること */
export function editMessage(
  target: EditTarget,
  before: ArConfig | null,
  after: ArConfig,
  version: number,
  notice = '',
): string {
  return (
    `${EDIT_START}${LABELS[target]} を手で編集し、確定しました。` +
    `${publishedNote(before, after, version, '手で直した項目')}編集を受け取ったことを短く伝えてください。${notice}`
  );
}

/** 前の内容（from の版）に戻したことを Claude に伝える文。version は戻した内容の新しい版 */
export function restoreMessage(
  from: number,
  before: ArConfig | null,
  after: ArConfig,
  version: number,
  notice = '',
): string {
  return (
    `${RESTORE_START}バージョン ${from} の内容に戻しました。` +
    `${publishedNote(before, after, version, '戻って変わった項目')}戻したことを受け取ったと短く伝えてください。${notice}`
  );
}
