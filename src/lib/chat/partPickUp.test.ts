import { describe, expect, it } from 'vitest';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { keepPartPickUp } from './partPickUp';

const features = (pickUp?: boolean, fireworks = false): ImageTrackingConfig['features'] => ({
  fireworks,
  ambient: { type: 'none' },
  ...(pickUp === undefined ? {} : { pickUp }),
});

describe('keepPartPickUp（part-pick-up.md の R11）', () => {
  it('省いた書き出しでは前の true を残し、やめ方を伝える。ほかの機能は書かれたとおりにする', () => {
    expect(keepPartPickUp(features(true), features(undefined, true))).toEqual({
      features: features(true, true),
      notice:
        'features.pickUp（true）は書かれていなかったので、前の値を残しました。やめるときは features.pickUp に false を書いてください。',
    });
  });

  it('書いた値はそのまま使う', () => {
    for (const next of [features(true), features(false)]) {
      expect(keepPartPickUp(features(true), next)).toEqual({ features: next, notice: '' });
    }
  });

  it('前の設定が無い・前も OFF なら、何も足さず伝えない', () => {
    for (const previous of [null, features(), features(false)]) {
      expect(keepPartPickUp(previous, features())).toEqual({ features: features(), notice: '' });
    }
  });
});
