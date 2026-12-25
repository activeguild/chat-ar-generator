import type { Background } from './scenes';

/** 背景の正面の向き（画像の中央から右へ何度。左は負。docs/specs/background-front.md）の範囲 */
export const MAX_TURN = 180;

/** いまの向きを画面に出す言葉 */
export function frontText(turn: number): string {
  if (turn === 0) return '画像の中央';
  if (Math.abs(turn) === MAX_TURN) return '画像の中央の反対側';
  return `画像の中央から${turn > 0 ? '右' : '左'}へ ${Math.abs(turn)} 度`;
}

/** 正面を見本の中央に出すために、横に並べた画像を左へずらす量（画像 1 枚の幅に対する割合。0 以上 1 未満） */
export function stripShift(turn: number): number {
  return ((turn + 360) % 360) / 360;
}

/** 正面の向きを変えた背景。画像の中央（0）は、項目の無い書き方にそろえる */
export function withTurn(background: Background, turn: number): Background {
  const { turn: _before, ...rest } = background;
  return turn === 0 ? rest : { ...rest, turn };
}

/**
 * 正面を中央にして、幅 cut で横に切り出すときの、左端の x（画像の幅は width）。画像の右の端をまたぐときは、
 * 左の端の続きを同じ所に重ねて描くための 2 つ目も返す（はみ出した分は、キャンバスが描かない）
 */
export function frontCuts(width: number, cut: number, turn = 0): number[] {
  const x = ((0.5 + turn / 360) * width - cut / 2 + width) % width;
  return x + cut > width ? [x, x - width] : [x];
}
