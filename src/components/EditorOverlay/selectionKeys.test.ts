import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { objectPosition, placeObjectAt } from '../../lib/ar360/editing';
import type { ImageTrackingConfig } from '../../lib/imageTracking/config';
import {
  editSelection,
  isTyping,
  NOTHING,
  type Nudge,
  nudgeKey,
  nudgeSelected,
  selectionKey,
} from './selectionKeys';

const scene = (index: number) => ({ ...NOTHING, scene: { kind: 'object' as const, index } });
const part = (index: number) => ({ ...NOTHING, part: { kind: 'part' as const, index } });
const block = (index: number) => ({ ...NOTHING, block: index });

const objects = (count: number): Ar360Config => ({
  ...editConfig,
  objects: Array.from({ length: count }, (_, i) => ({
    ...(editConfig.objects[0] as Ar360Config['objects'][number]),
    label: `物${i + 1}`,
  })),
});
const labels = (config: unknown) => (config as Ar360Config).objects.map((o) => o.label);
/** 3D の形だけを並べた設定（1 つまでの決まりも、リンクも無い） */
const shapes = (count: number): ImageTrackingConfig => ({
  ...itConfig,
  parts: Array.from({ length: count }, (_, i) => ({
    type: 'text' as const,
    text: `文${i + 1}`,
    x: i,
    y: 0,
    z: 0,
    size: 0.5,
    tilt: 0,
  })) as unknown as ImageTrackingConfig['parts'],
});

describe('selectionKey', () => {
  const key = (name: string, options: KeyboardEventInit = {}) =>
    selectionKey(new KeyboardEvent('keydown', { key: name, ...options }));

  it('消す: Delete・Backspace、複製: Ctrl+D・⌘D', () => {
    expect(key('Delete')).toBe('remove');
    expect(key('Backspace')).toBe('remove');
    expect(key('d', { ctrlKey: true })).toBe('duplicate');
    expect(key('d', { metaKey: true })).toBe('duplicate');
    // Caps Lock が ON
    expect(key('D', { ctrlKey: true })).toBe('duplicate');
  });

  it.each([
    ['d', {}],
    ['a', { ctrlKey: true }],
    ['D', { ctrlKey: true, shiftKey: true }],
    ['d', { metaKey: true, altKey: true }],
    ['d', { ctrlKey: true, metaKey: true }],
    ['Delete', { ctrlKey: true }],
    ['Backspace', { metaKey: true }],
    ['Delete', { shiftKey: true }],
    ['Backspace', { altKey: true }],
    ['Backspace', { isComposing: true }],
    ['Backspace', { keyCode: 229 }],
  ])('働かない: %s %o', (name, options) => {
    expect(key(name, options)).toBeNull();
  });
});

describe('isTyping', () => {
  it('文字を打つ欄・選択欄と、書き換えられる部品の中だけ true', () => {
    document.body.innerHTML =
      '<input><textarea></textarea><select></select><button>a</button><h1 contenteditable="plaintext-only"><b>b</b></h1>';
    const at = (selector: string) => isTyping(document.querySelector(selector));
    expect(['input', 'textarea', 'select', 'h1', 'b'].map(at)).toEqual(Array(5).fill(true));
    expect(at('button')).toBe(false);
    expect(isTyping(document.body)).toBe(false);
    expect(isTyping(window)).toBe(false);
    document.body.innerHTML = '';
  });
});

describe('editSelection', () => {
  it('360 度: 消すと、来た物が選ばれる。最後の物なら 1 つ前。最後の 1 つは消せない', () => {
    const middle = editSelection('remove', { config: objects(3), selection: scene(1) });
    expect(labels(middle?.config)).toEqual(['物1', '物3']);
    expect(middle?.selection).toEqual(scene(1));
    const last = editSelection('remove', { config: objects(3), selection: scene(2) });
    expect(labels(last?.config)).toEqual(['物1', '物2']);
    expect(last?.selection).toEqual(scene(1));
    expect(editSelection('remove', { config: objects(1), selection: scene(0) })).toBeNull();
  });

  it('360 度: 複製は最後に入って選ばれる。12 個なら増えない', () => {
    const copied = editSelection('duplicate', { config: objects(11), selection: scene(0) });
    expect(labels(copied?.config)).toHaveLength(12);
    expect(labels(copied?.config)[11]).toBe('物1');
    expect(copied?.selection).toEqual(scene(11));
    expect(editSelection('duplicate', { config: objects(12), selection: scene(0) })).toBeNull();
  });

  it('画像トラッキング: 消す・複製する。最後の 1 つは消せず、1 つまでの部品は複製できない', () => {
    const texts = (config: unknown) =>
      (config as ImageTrackingConfig).parts.map((p) => 'text' in p && p.text);
    const removed = editSelection('remove', { config: shapes(2), selection: part(1) });
    expect(texts(removed?.config)).toEqual(['文1']);
    expect(removed?.selection).toEqual(part(0));
    expect(editSelection('remove', { config: shapes(1), selection: part(0) })).toBeNull();
    const copied = editSelection('duplicate', { config: shapes(2), selection: part(0) });
    expect(texts(copied?.config)).toEqual(['文1', '文2', '文1']);
    expect(copied?.selection).toEqual(part(2));
    const video = itConfig.parts.findIndex((p) => p.type === 'video');
    expect(video).toBeGreaterThanOrEqual(0);
    expect(editSelection('duplicate', { config: itConfig, selection: part(video) })).toBeNull();
  });

  it('LP: 複製はすぐ下に入って選ばれる。開始ボタンは消せず、複製もできない', () => {
    const { blocks } = editConfig.lp;
    const present = { config: editConfig, selection: block(0) };
    const copied = editSelection('duplicate', present);
    expect(copied?.config.lp.blocks).toEqual([blocks[0], ...blocks]);
    expect(copied?.selection).toEqual(block(1));
    const removed = editSelection('remove', present);
    expect(removed?.config.lp.blocks).toEqual(blocks.slice(1));
    expect(removed?.selection).toEqual(block(0));
    const button = blocks.findIndex((b) => b.type === 'button');
    for (const type of ['remove', 'duplicate'] as const) {
      expect(editSelection(type, { config: editConfig, selection: block(button) })).toBeNull();
    }
  });

  it('中央で消す: LP の文字を書き換えられる部品は消さず、文字の無い部品と 3D の物は消す', () => {
    const withBlocks = (blocks: unknown[]) =>
      ({ ...editConfig, lp: { ...editConfig.lp, blocks } }) as Ar360Config;
    const other = { type: 'spacer', size: 'small' };
    const inMiddle = (target: unknown) =>
      editSelection('removeInMiddle', { config: withBlocks([target, other]), selection: block(0) });
    for (const type of ['heading', 'text', 'list', 'note', 'share']) {
      expect(inMiddle({ type })).toBeNull();
      const config = withBlocks([{ type }, other]);
      expect(editSelection('remove', { config, selection: block(0) })?.config.lp.blocks).toEqual([
        other,
      ]);
    }
    expect(inMiddle({ type: 'image' })?.config.lp.blocks).toEqual([other]);
    const object = editSelection('removeInMiddle', { config: objects(2), selection: scene(0) });
    expect(labels(object?.config)).toEqual(['物2']);
    const text = editSelection('removeInMiddle', { config: shapes(2), selection: part(0) });
    expect(text?.config).toMatchObject({ parts: [{ text: '文2' }] });
  });

  it('何も選んでいない・設定のまとまりを選んでいるときは何もしない', () => {
    for (const type of ['remove', 'duplicate'] as const) {
      expect(editSelection(type, { config: editConfig, selection: NOTHING })).toBeNull();
      expect(
        editSelection(type, {
          config: editConfig,
          selection: { ...NOTHING, scene: { kind: 'section', section: 'layout' } },
        }),
      ).toBeNull();
      expect(
        editSelection(type, {
          config: itConfig,
          selection: { ...NOTHING, part: { kind: 'section', section: 'colors' } },
        }),
      ).toBeNull();
    }
  });
});

describe('矢印キー（editor-arrow-keys.md）', () => {
  const key = (name: string, options: KeyboardEventInit = {}) =>
    nudgeKey(new KeyboardEvent('keydown', { key: name, ...options }));

  it('矢印キーは左右・奥・手前、Shift と一緒なら高さ（R1・R3）', () => {
    expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a'].map((k) => key(k))).toEqual([
      'left',
      'right',
      'up',
      'down',
      null,
    ]);
    const shift = { shiftKey: true };
    expect(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map((k) => key(k, shift))).toEqual([
      'raise',
      'lower',
      null,
      null,
    ]);
  });

  it('Ctrl・⌘・Alt と一緒・日本語の変換中は働かない（R5）', () => {
    for (const options of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { isComposing: true },
    ]) {
      expect(key('ArrowUp', options)).toBeNull();
    }
  });

  it.each([
    [0, { right: [0.1, -5], up: [0, -5.1], left: [-0.1, -5], down: [0, -4.9] }],
    [1, { right: [0, -5.1], up: [-0.1, -5], left: [0, -4.9], down: [0.1, -5] }],
    [2, { right: [-0.1, -5], up: [0, -4.9], left: [0.1, -5], down: [0, -5.1] }],
    [3, { right: [0, -4.9], up: [0.1, -5], left: [0, -5.1], down: [-0.1, -5] }],
  ])('見ている向き %i に合わせて動く（R2）', (facing, expected) => {
    const from = placeObjectAt(editConfig, 0, { x: 0, y: 0, z: -5 });
    for (const [nudge, [x, z]] of Object.entries(expected)) {
      expect(objectPosition(nudgeSelected(from, 0, nudge as Nudge, facing), 0)).toEqual({
        x,
        y: 0,
        z,
      });
    }
    for (const [nudge, y] of [
      ['raise', 0.1],
      ['lower', -0.1],
    ] as const) {
      const next = nudgeSelected(from, 0, nudge, facing);
      expect(objectPosition(next, 0)).toEqual({ x: 0, y, z: -5 });
    }
  });
});
