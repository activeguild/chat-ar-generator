import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { ArConfig } from '../ar/config';
import type { Ar360Config } from '../ar360/config';
import { addObject, moveBlock, moveObject, removeObject, transformObject } from '../ar360/editing';
import {
  canRedo,
  canUndo,
  changePlace,
  type EditAction,
  type EditHistory,
  editHistory,
  historyKey,
  startHistory,
} from './editHistory';

const start = (config: ArConfig = editConfig) => startHistory<string | null>(config, null);
const run = (history: EditHistory<string | null>, ...actions: EditAction<string | null>[]) =>
  actions.reduce(editHistory, history);
const change = (config: ArConfig, at = 0) => ({ type: 'change', config, at }) as const;
const select = (selection: string | null) => ({ type: 'select', selection }) as const;
const undo = { type: 'undo' } as const;
const redo = { type: 'redo' } as const;

const title = (text: string): ArConfig => ({ ...editConfig, title: text });
const lp = (patch: Partial<Ar360Config['lp']>, from: Ar360Config = editConfig): Ar360Config => ({
  ...from,
  lp: { ...from.lp, ...patch },
});

describe('changePlace（続けて直した分をまとめる目印）', () => {
  it('文字・数・色・選択肢を 1 つ直したら、その欄の場所', () => {
    expect(changePlace(editConfig, title('星'))).toBe('title');
    expect(changePlace(editConfig, lp({ align: 'left' }))).toBe('lp.align');
    const blocks = editConfig.lp.blocks.map((b, i) =>
      i === 0 ? { ...b, text: '星の森' } : b,
    ) as Ar360Config['lp']['blocks'];
    expect(changePlace(editConfig, lp({ blocks }))).toBe('lp.blocks.0.text');
  });

  it('無かった数・文字を足した欄も同じ場所で見る', () => {
    const scaled = transformObject(editConfig, 0, { scale: 2 });
    expect(changePlace(editConfig, scaled)).toBe('objects.0.scale');
    expect(changePlace(scaled, transformObject(scaled, 0, { scale: 2.5 }))).toBe('objects.0.scale');
  });

  it('同じオブジェクトの方角と高さを一度に動かしたら、そのオブジェクトの場所', () => {
    const moved = moveObject(editConfig, 1, 200, 2);
    expect(changePlace(moved, moveObject(moved, 1, 210, 3))).toBe('objects.1');
  });

  it('ON/OFF・足す・消す・並べ替え・まとまりを足すのは、まとめない（null）', () => {
    const findGame = { ...editConfig.features, findGame: !editConfig.features.findGame };
    expect(changePlace(editConfig, { ...editConfig, features: findGame })).toBeNull();
    expect(changePlace(editConfig, addObject(editConfig, null))).toBeNull();
    expect(changePlace(editConfig, removeObject(editConfig, 0))).toBeNull();
    const headings = lp({
      blocks: [
        { type: 'text', text: '一' },
        { type: 'text', text: '二' },
        { type: 'button', text: '開始' },
      ],
    });
    expect(changePlace(headings, moveBlock(headings, 0, 1))).toBeNull();
    const rotated = transformObject(editConfig, 0, { rotation: { x: 0, y: 90, z: 0 } });
    expect(changePlace(editConfig, rotated)).toBeNull();
    // 離れた 2 つの欄を一度に直した
    expect(changePlace(editConfig, { ...lp({ align: 'left' }), title: '星' })).toBeNull();
  });

  it('何も変わっていなければ null', () => {
    expect(changePlace(editConfig, structuredClone(editConfig))).toBeNull();
  });
});

describe('editHistory', () => {
  it('開いた直後は、戻すことも進めることもできない（しても何も変わらない）', () => {
    const history = start();
    expect(history.present).toEqual({ config: editConfig, selection: null });
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(run(history, undo)).toBe(history);
    expect(run(history, redo)).toBe(history);
  });

  it('1 回分ずつ戻る・進む', () => {
    const history = run(start(), change(title('一'), 0), change(lp({ align: 'left' }), 0));
    expect(canUndo(history)).toBe(true);
    const once = run(history, undo);
    expect(once.present.config).toEqual(title('一'));
    expect(canUndo(once)).toBe(true);
    expect(canRedo(once)).toBe(true);
    const twice = run(once, undo);
    expect(twice.present.config).toBe(editConfig);
    expect(canUndo(twice)).toBe(false);
    const again = run(twice, redo, redo);
    expect(again.present.config).toEqual(lp({ align: 'left' }));
    expect(canRedo(again)).toBe(false);
  });

  it('戻すと直す直前に選んでいたもの、やり直すと戻す直前に選んでいたものを選ぶ', () => {
    const history = run(start(), select('2 つ目'), change(title('一')), select('背景'));
    expect(history.present.selection).toBe('背景');
    const undone = run(history, undo);
    expect(undone.present.selection).toBe('2 つ目');
    expect(run(undone, select('機能'), redo).present.selection).toBe('背景');
  });

  it('選ぶだけでは 1 回分に数えず、やり直せる分も消さない', () => {
    expect(canUndo(run(start(), select('背景')))).toBe(false);
    expect(canRedo(run(start(), change(title('一')), undo, select('背景')))).toBe(true);
  });

  it('同じ欄は、間がちょうど 1 秒までは 1 回分、それより長ければ別の 1 回分にする', () => {
    const typed = run(start(), change(title('一'), 0), change(title('一二'), 1000));
    expect(run(typed, undo).present.config).toBe(editConfig);
    const paused = run(start(), change(title('一'), 0), change(title('一二'), 1001));
    expect(run(paused, undo).present.config).toEqual(title('一'));
    // 間は、最初ではなく 1 つ前に直した時刻から測る
    const long = run(
      start(),
      change(title('一'), 0),
      change(title('一二'), 900),
      change(title('一二三'), 1800),
    );
    expect(run(long, undo).present.config).toBe(editConfig);
  });

  it('続けて直しても、別の欄・まとめない直し方は別の 1 回分にする', () => {
    const both = run(
      start(),
      change(title('一'), 0),
      change({ ...title('一'), description: '説明' }, 10),
    );
    expect(run(both, undo).present.config).toEqual(title('一'));
    const one = addObject(editConfig, null);
    const added = run(start(), change(one, 0), change(addObject(one, null), 10));
    expect(run(added, undo).present.config).toBe(one);
  });

  it('戻した直後に同じ欄を直しても、戻した所から新しい 1 回分にする。やり直せる分は消える', () => {
    const history = run(
      start(),
      change(title('一'), 0),
      change(title('二'), 5000),
      undo,
      change(title('三'), 5100),
    );
    expect(canRedo(history)).toBe(false);
    expect(run(history, undo).present.config).toEqual(title('一'));
  });

  it('続けて直して元の値に戻ったら、何も起きない 1 回分を残さない', () => {
    const history = run(start(), change(title('一'), 0), change(title(editConfig.title), 100));
    expect(canUndo(history)).toBe(false);
    // 続けて別の値を打っても、直す前に戻せる
    const more = run(history, change(title('二'), 200));
    expect(run(more, undo).present.config).toEqual(editConfig);
  });

  it('中身の同じ設定が来ても 1 回分に数えず、やり直せる分も消さない', () => {
    const undone = run(start(), change(title('一'), 0), undo);
    const same = structuredClone(editConfig);
    const history = run(undone, change(same, 10));
    expect(history.present.config).toBe(same);
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(true);
  });

  it('新しい順に 100 回分まで戻せる', () => {
    const edits = Array.from({ length: 101 }, (_, i) => change(title(`${i + 1}`), i * 5000));
    const history = run(start(), ...edits);
    const back = run(history, ...Array.from({ length: 100 }, () => undo));
    expect(back.present.config).toEqual(title('1'));
    expect(canUndo(back)).toBe(false);
  });
});

describe('historyKey', () => {
  const key = (name: string, options: KeyboardEventInit = {}) =>
    historyKey(new KeyboardEvent('keydown', { key: name, ...options }));

  it('元に戻す: Ctrl+Z / ⌘Z', () => {
    expect(key('z', { ctrlKey: true })).toBe('undo');
    expect(key('z', { metaKey: true })).toBe('undo');
    // Caps Lock が ON
    expect(key('Z', { ctrlKey: true })).toBe('undo');
  });

  it('やり直す: Ctrl+Shift+Z / ⌘⇧Z / Ctrl+Y', () => {
    expect(key('Z', { ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(key('z', { metaKey: true, shiftKey: true })).toBe('redo');
    expect(key('y', { ctrlKey: true })).toBe('redo');
  });

  it('ほかのキー・変換中のキーは null', () => {
    expect(key('z')).toBeNull();
    expect(key('y')).toBeNull();
    expect(key('a', { ctrlKey: true })).toBeNull();
    expect(key('z', { ctrlKey: true, altKey: true })).toBeNull();
    expect(key('y', { metaKey: true })).toBeNull();
    expect(key('y', { ctrlKey: true, metaKey: true })).toBeNull();
    expect(key('y', { ctrlKey: true, shiftKey: true })).toBeNull();
    expect(key('z', { ctrlKey: true, isComposing: true })).toBeNull();
    expect(key('z', { ctrlKey: true, keyCode: 229 })).toBeNull();
  });
});
