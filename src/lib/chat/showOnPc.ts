import type { ImageTrackingConfig } from '../imageTracking/config';

type Target = ImageTrackingConfig['target'];

/**
 * Claude が target.showOnPc（lp-target-on-pc.md）を省いた書き出しに前の true を残し、残したことを Claude に伝える文を返す。
 * 編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする
 */
export function keepShowOnPc(
  previous: Target | null,
  next: Target,
): { target: Target; notice: string } {
  if (next.showOnPc !== undefined || !previous?.showOnPc) return { target: next, notice: '' };
  return {
    target: { ...next, showOnPc: true },
    notice:
      'target.showOnPc（true）は書かれていなかったので、前の値を残しました。やめるときは target.showOnPc に false を書いてください。',
  };
}
