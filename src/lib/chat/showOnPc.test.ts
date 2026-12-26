import { describe, expect, it } from 'vitest';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { keepShowOnPc } from './showOnPc';

const target = (showOnPc?: boolean, file = 'image-1.jpg'): ImageTrackingConfig['target'] =>
  showOnPc === undefined ? { file } : { file, showOnPc };

describe('keepShowOnPc（lp-target-on-pc.md の R7）', () => {
  it('省いた書き出しでは前の true を残し、やめ方を伝える。かざす画像を替えても残す', () => {
    expect(keepShowOnPc(target(true), target(undefined, 'image-2.png'), false)).toEqual({
      target: target(true, 'image-2.png'),
      notice:
        'target.showOnPc（true）は書かれていなかったので、前の値を残しました。やめるときは target.showOnPc に false を書いてください。',
    });
  });

  it('書いた値はそのまま使う', () => {
    for (const next of [target(true), target(false)]) {
      expect(keepShowOnPc(target(true), next, false)).toEqual({ target: next, notice: '' });
    }
  });

  it('前の設定が無い・前も出していないなら、何も足さず伝えない', () => {
    for (const previous of [null, target(), target(false)]) {
      expect(keepShowOnPc(previous, target(), false)).toEqual({ target: target(), notice: '' });
    }
  });
});
