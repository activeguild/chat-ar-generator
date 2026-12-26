import { A4, paintPng } from './printPoster';

/** 切る目印の「＋」。腕の長さは 2 mm で、1 枚の中身（縁から 4 mm 以上内側）には届かない */
const MARK = { color: '#999999', arm: 24, line: 2 };

/** A4 に並べる 1 枚の大きさ（300 dpi の px）と枚数 */
export type Tiles = { width: number; height: number; columns: number; rows: number };

/**
 * 同じ物を A4 の真ん中にすき間なく並べ、角に切る目印を付けた PNG（そのまま保存できる data URL）。
 * drawOne には、1 枚の左上の場所を渡す
 */
export function paintTiles(
  { width, height, columns, rows }: Tiles,
  drawOne: (g: CanvasRenderingContext2D, left: number, top: number) => void,
): string {
  const xs = Array.from(
    { length: columns + 1 },
    (_, column) => (A4.width - width * columns) / 2 + column * width,
  );
  const ys = Array.from(
    { length: rows + 1 },
    (_, row) => (A4.height - height * rows) / 2 + row * height,
  );
  return paintPng(A4.width, A4.height, (g) => {
    for (const top of ys.slice(0, -1)) for (const left of xs.slice(0, -1)) drawOne(g, left, top);
    g.fillStyle = MARK.color;
    const { arm, line } = MARK;
    for (const y of ys) {
      for (const x of xs) {
        g.fillRect(x - arm, y - line / 2, arm * 2, line);
        g.fillRect(x - line / 2, y - arm, line, arm * 2);
      }
    }
  });
}

/** 1 枚の左上から測った場所を、紙の上の場所にする */
export const placeAt = <T extends { centerX: number; centerY: number }>(
  box: T,
  left: number,
  top: number,
): T => ({ ...box, centerX: left + box.centerX, centerY: top + box.centerY });
