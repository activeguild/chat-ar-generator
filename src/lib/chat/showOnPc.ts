import type { ImageTrackingConfig } from '../imageTracking/config';

type Target = ImageTrackingConfig['target'];

/**
 * Claude が target.showOnPc（lp-target-on-pc.md）を省いた書き出しに前の true を残し、残したことを Claude に伝える文を返す。
 * 編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする。
 * fromSample は、前のかざす画像が例の見本か。見本を試すために付いていた true は、替えた画像には引き継がない（start-from-image-example.md の R4）
 */
export function keepShowOnPc(
  previous: Target | null,
  next: Target,
  fromSample: boolean,
): { target: Target; notice: string } {
  if (next.showOnPc !== undefined || !previous?.showOnPc) return { target: next, notice: '' };
  if (fromSample && next.file !== previous.file) {
    return {
      target: next,
      notice:
        '見本を試すための値だった target.showOnPc は外しました。PC で見た人にも試してもらいたいとユーザーが答えているなら、target.showOnPc に true を書いてください。',
    };
  }
  return {
    target: { ...next, showOnPc: true },
    notice:
      'target.showOnPc（true）は書かれていなかったので、前の値を残しました。やめるときは target.showOnPc に false を書いてください。',
  };
}
