import type { ImageTrackingConfig } from '../imageTracking/config';

type Features = ImageTrackingConfig['features'];

/**
 * Claude が features.pickUp（part-pick-up.md）を省いた書き出しに前の true を残し、残したことを Claude に伝える文を返す。
 * 編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする
 */
export function keepPartPickUp(
  previous: Features | null,
  next: Features,
): { features: Features; notice: string } {
  if (next.pickUp !== undefined || !previous?.pickUp) return { features: next, notice: '' };
  return {
    features: { ...next, pickUp: true },
    notice:
      'features.pickUp（true）は書かれていなかったので、前の値を残しました。やめるときは features.pickUp に false を書いてください。',
  };
}
