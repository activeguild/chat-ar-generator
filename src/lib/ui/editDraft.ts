import { type ArConfig, isImageTracking } from '../ar/config';
import { sameConfig } from '../ar360/editing';
import type { EditTarget } from '../chat/edit';

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** どの編集画面の、どの設定を元にした途中か */
export type EditDraftPlace = {
  projectId: string;
  target: EditTarget;
  /** 編集の元にした設定の版 */
  version: number;
};

export type EditDraft = {
  config: ArConfig;
  /** 最後に直した時刻（ISO 8601） */
  savedAt: string;
};

export const editDraftKey = ({ projectId, target }: Omit<EditDraftPlace, 'version'>) =>
  `chat-ar-generator:edit-draft:${projectId}:${target}`;

// 空にした数の欄は NaN で持つ。JSON では null になり、読むと既定の値の入った欄に見えるので、目印に置き換える
const EMPTY_NUMBER = '\u0000NaN';

const stringify = (value: unknown) =>
  JSON.stringify(value, (_, item) => (Number.isNaN(item) ? EMPTY_NUMBER : item));

function parse(raw: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(raw ?? '{}', (_, item) => (item === EMPTY_NUMBER ? Number.NaN : item));
    return value ?? {};
  } catch {
    return {};
  }
}

/** ほかのタブが、もっと新しい設定を元に残した内容か。古いままのタブで上書きしたり消したりしない */
function isNewer(raw: string | null, version: number): boolean {
  const saved = parse(raw).version;
  return typeof saved === 'number' && saved > version;
}

/** 保存した途中の内容。壊れている・別の版の設定を元にしている・いまの設定と同じなら null */
export function parseEditDraft(
  raw: string | null,
  version: number,
  current: ArConfig,
): EditDraft | null {
  const saved = parse(raw);
  const { config, savedAt } = saved;
  // 編集画面を閉じている間に会話などで設定が変わっていたら、途中の内容に戻すとその変更を消してしまう
  if (saved.version !== version) return null;
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) return null;
  if (typeof config !== 'object' || config === null) return null;
  const draft = config as ArConfig;
  if (isImageTracking(draft) !== isImageTracking(current) || sameConfig(draft, current)) {
    return null;
  }
  return { config: draft, savedAt };
}

// window.localStorage は取り出すだけで例外になることがある（Cookie を拒否したブラウザなど）ので、取り出しも try の中で行う
export function loadEditDraft(
  storage: () => DraftStorage,
  place: EditDraftPlace,
  current: ArConfig,
): EditDraft | null {
  try {
    return parseEditDraft(storage().getItem(editDraftKey(place)), place.version, current);
  } catch (error) {
    console.error('編集の途中の内容を読めませんでした', error);
    return null;
  }
}

export function saveEditDraft(
  storage: () => DraftStorage,
  place: EditDraftPlace,
  draft: EditDraft,
): void {
  try {
    const key = editDraftKey(place);
    if (isNewer(storage().getItem(key), place.version)) return;
    storage().setItem(key, stringify({ version: place.version, ...draft }));
  } catch (error) {
    console.error('編集の途中の内容を保存できませんでした', error);
  }
}

export function clearEditDraft(storage: () => DraftStorage, place: EditDraftPlace): void {
  try {
    const key = editDraftKey(place);
    if (isNewer(storage().getItem(key), place.version)) return;
    storage().removeItem(key);
  } catch (error) {
    console.error('編集の途中の内容を消せませんでした', error);
  }
}
