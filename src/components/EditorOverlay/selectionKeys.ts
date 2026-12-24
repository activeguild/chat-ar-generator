import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import {
  duplicateBlock,
  duplicateObject,
  removeBlock,
  removeObject,
} from '../../lib/ar360/editing';
import { duplicatePart, removePart } from '../../lib/imageTracking/editing';
import { type EditKey, isConverting, type Snapshot } from '../../lib/ui/editHistory';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import type { SceneSelection } from '../SceneHierarchy/SceneHierarchy';

/** 選んでいるもの。編集画面ごとに 1 つだけを使う */
export type Selection = {
  block: number | null;
  scene: SceneSelection | null;
  part: PartsSelection | null;
};
export const NOTHING: Selection = { block: null, scene: null, part: null };

export type SelectionEdit = 'remove' | 'duplicate';

/** 選んだ物を消す・複製するキーか（Delete / Backspace、Ctrl+D / ⌘D） */
export function selectionKey(event: EditKey): SelectionEdit | null {
  if (isConverting(event) || event.shiftKey || event.altKey) return null;
  if (event.ctrlKey || event.metaKey) return event.key.toLowerCase() === 'd' ? 'duplicate' : null;
  return event.key === 'Delete' || event.key === 'Backspace' ? 'remove' : null;
}

/** 文字を打つ欄・選択欄の中か。中央のページ（別の window）の要素も受けるので、instanceof では見分けない */
export function isTyping(target: EventTarget | null): boolean {
  const field = 'input, textarea, select, [contenteditable]';
  return Boolean((target as Partial<Element> | null)?.closest?.(field));
}

/** 選んだ物を消した・複製した後の設定と選択。左の一覧のボタンと同じ結果にする。できないときは null */
export function editSelection(
  type: SelectionEdit,
  { config, selection }: Snapshot<Selection>,
): Snapshot<Selection> | null {
  const removing = type === 'remove';
  const edited = (next: ArConfig, selected: Partial<Selection>) =>
    next === config ? null : { config: next, selection: { ...NOTHING, ...selected } };
  const { block, scene, part } = selection;
  if (block !== null) {
    const index = removing ? Math.min(block, config.lp.blocks.length - 2) : block + 1;
    return edited((removing ? removeBlock : duplicateBlock)(config, block), { block: index });
  }
  if (isImageTracking(config)) {
    const { length } = config.parts;
    if (part?.kind !== 'part' || (removing && length <= 1)) return null;
    const index = removing ? Math.min(part.index, length - 2) : length;
    return edited((removing ? removePart : duplicatePart)(config, part.index), {
      part: { kind: 'part', index },
    });
  }
  if (scene?.kind !== 'object') return null;
  const { length } = config.objects;
  const index = removing ? Math.min(scene.index, length - 2) : length;
  return edited((removing ? removeObject : duplicateObject)(config, scene.index), {
    scene: { kind: 'object', index },
  });
}
