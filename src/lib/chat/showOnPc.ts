import type { ImageTrackingConfig } from '../imageTracking/config';

type Target = ImageTrackingConfig['target'];

/**
 * Claude が target.showOnPc（lp-target-on-pc.md）を省いた書き出しに前の true を残し、残したことを Claude に伝える文を返す。
 * 編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする。
 * fromSample は、前のかざす画像が例の見本か。例には見本を試すために最初から true が付いていて、ユーザーが付けたかは見分けられないので、替えた画像には引き継がずに確かめさせる（start-from-image-example.md の R4）
 */
export function keepShowOnPc(
  previous: Target | null,
  next: Target,
  fromSample: boolean,
): { target: Target; notice: string } {
  if (next.showOnPc !== undefined || previous?.showOnPc === undefined) {
    return { target: next, notice: '' };
  }
  // やめると決めた後の省略を、下で外したとき（undefined になる）と readFirst.ts が見分けられるようにする
  if (!previous.showOnPc) return { target: { ...next, showOnPc: false }, notice: '' };
  if (fromSample && next.file !== previous.file) {
    return {
      target: next,
      notice:
        'かざす画像を見本から替えたので、target.showOnPc（true）は引き継いでいません（例には、見本を試すために最初から付いています）。ユーザーが編集画面で付けた・PC で見た人にも試してもらいたいと言っていたなら、target.showOnPc に true を書いてください。分からなければ、どちらにするかをユーザーに聞いてください。',
    };
  }
  return {
    target: { ...next, showOnPc: true },
    notice:
      'target.showOnPc（true）は書かれていなかったので、前の値を残しました。やめるときは target.showOnPc に false を書いてください。',
  };
}
