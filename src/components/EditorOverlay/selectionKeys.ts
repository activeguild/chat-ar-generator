import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import type { Ar360Config, LpBlock } from '../../lib/ar360/config';
import {
  duplicateBlock,
  duplicateObject,
  nudgeObject,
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

/** removeInMiddle は、中央（キャンバス・3D ビュー）を触った後の「消す」 */
export type SelectionEdit = 'remove' | 'removeInMiddle' | 'duplicate';

/** LP のキャンバスで文字を書き換えられる部品（runtime/lp-editor.js と同じ） */
const TEXT_BLOCKS = ['heading', 'text', 'list', 'note', 'button', 'share'];

/** 選んだ物を消す・複製するキーか（Delete / Backspace、Ctrl+D / ⌘D） */
export function selectionKey(event: EditKey): 'remove' | 'duplicate' | null {
  if (isConverting(event) || event.shiftKey || event.altKey) return null;
  // Mac の ⌃⌘D は、辞書を引くキー
  if (event.ctrlKey && event.metaKey) return null;
  if (event.ctrlKey || event.metaKey) return event.key.toLowerCase() === 'd' ? 'duplicate' : null;
  return event.key === 'Delete' || event.key === 'Backspace' ? 'remove' : null;
}

/** 選んだ物を動かす向き。left〜down は画面の左右・奥・手前、raise・lower は高さ */
export type Nudge = 'left' | 'right' | 'up' | 'down' | 'raise' | 'lower';

const ARROWS: Partial<Record<string, Nudge>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** 選んだ物を少しずつ動かすキーか（矢印キー。Shift＋↑↓ は高さ） */
export function nudgeKey(event: EditKey): Nudge | null {
  if (isConverting(event) || event.ctrlKey || event.metaKey || event.altKey) return null;
  const nudge = ARROWS[event.key] ?? null;
  if (!event.shiftKey) return nudge;
  if (nudge === 'up') return 'raise';
  return nudge === 'down' ? 'lower' : null;
}

// 見ている向き（facing。手前から見るのが 0 で、右へ 90 度回るごとに 1）で、画面の右にあたる床の向き
const RIGHT = [
  { axis: 'x', sign: 1 },
  { axis: 'z', sign: -1 },
  { axis: 'x', sign: -1 },
  { axis: 'z', sign: 1 },
] as const;
const TURNS = { right: 0, up: 1, left: 2, down: 3 };

/** 選んだ物を、見ている向きに合わせて動かした後の設定（docs/specs/editor-arrow-keys.md の R1〜R3） */
export function nudgeSelected(
  config: Ar360Config,
  index: number,
  nudge: Nudge,
  facing: number,
): Ar360Config {
  if (nudge === 'raise') return nudgeObject(config, index, 'y', 1);
  if (nudge === 'lower') return nudgeObject(config, index, 'y', -1);
  const { axis, sign } = RIGHT[(facing + TURNS[nudge]) % 4] as (typeof RIGHT)[number];
  return nudgeObject(config, index, axis, sign);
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
  const removing = type !== 'duplicate';
  const edited = (next: ArConfig, selected: Partial<Selection>) =>
    next === config ? null : { config: next, selection: { ...NOTHING, ...selected } };
  const { block, scene, part } = selection;
  if (block !== null) {
    // 押してカーソルが出るまでや、文字を戻した後は、文字を消すつもりのキーが文字の外に届く。それで部品ごと消さない
    const { type: kind } = config.lp.blocks[block] as LpBlock;
    if (type === 'removeInMiddle' && TEXT_BLOCKS.includes(kind)) return null;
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
