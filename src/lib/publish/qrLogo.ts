/** QR コードの真ん中に入れるロゴ（docs/specs/qr-logo.md） */
export type QrLogo = {
  /** 書き出したページのフォルダでの名前 */
  file: string;
  image: HTMLImageElement;
  /** ロゴの下に敷く色 */
  ground: string;
};

export const WHITE = '#ffffff';
const DARK_GROUND = '#333333';

/** 覆う面積の目安と上限、1 辺の上限（QR コードの 1 辺に対する割合）。誤り訂正 H で直せる量に、汚れや反射の分を残す */
const AREA = 0.055;
const MAX_AREA = 0.08;
const MAX_SIDE = 0.4;
const MIN_CELLS = 5;

/** マスの数。QR コードの 1 辺はいつも奇数なので、真ん中にそろうように奇数にする */
const oddCells = (cells: number) => Math.max(2 * Math.round((cells - 1) / 2) + 1, MIN_CELLS);

/** ロゴを入れるために空ける、真ん中の長方形（マスの数）。aspect はロゴの横 ÷ 縦 */
export function logoHole(size: number, aspect: number): { width: number; height: number } {
  const width = oddCells(size * Math.min(MAX_SIDE, Math.sqrt(AREA * aspect)));
  const height = oddCells(size * Math.min(MAX_SIDE, Math.sqrt(AREA / aspect)));
  // マスの少ない QR コードでは、短い辺を最小のマスに上げた分だけ覆いすぎるので、長い辺を縮める
  if (width * height <= MAX_AREA * size ** 2) return { width, height };
  return width > height ? { width: width - 2, height } : { width, height: height - 2 };
}

/** 白い紙の上で、白と見分けられるとみなす、いちばん暗い成分の値 */
const SEEN_BELOW = 192;
/** 透けない所のうち、見分けられる所がこの割合より少ないロゴは、白い紙では見えない */
const SEEN_SHARE = 0.2;
/** 白い板に絵や文字が載ったロゴは、見分けられる所が少しでもあればよい（細い文字の黒は、面積では 1% に届かない） */
const PLATE = { opaque: 0.6, seen: 0.001 };

/** ロゴの下に敷く色。pixels はロゴの RGBA、buttonColor は「#rrggbb」 */
export function logoGround(pixels: Uint8ClampedArray, buttonColor: string): string {
  let opaque = 0;
  let seen = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.subarray(i, i + 4);
    if (alpha < 128) continue;
    opaque += 1;
    if (Math.min(red, green, blue) < SEEN_BELOW) seen += 1;
  }
  const plate = opaque / (pixels.length / 4) >= PLATE.opaque;
  if (seen >= opaque * (plate ? PLATE.seen : SEEN_SHARE)) return WHITE;
  const parts = [1, 3, 5].map((at) => Number.parseInt(buttonColor.slice(at, at + 2), 16));
  return Math.min(...parts) < SEEN_BELOW ? buttonColor : DARK_GROUND;
}

/** 空けた所に、地の色とロゴを描く。left・top は空けた所の左上、cell は 1 マスの大きさ */
export function drawLogo(
  g: CanvasRenderingContext2D,
  { image, ground }: QrLogo,
  hole: { width: number; height: number },
  { left, top, cell }: { left: number; top: number; cell: number },
) {
  const inset = (cells: number) => ({
    x: left + cells * cell,
    y: top + cells * cell,
    width: (hole.width - cells * 2) * cell,
    height: (hole.height - cells * 2) * cell,
  });
  g.fillStyle = WHITE;
  g.fillRect(left, top, hole.width * cell, hole.height * cell);
  const plate = inset(0.5);
  g.fillStyle = ground;
  g.fillRect(plate.x, plate.y, plate.width, plate.height);
  const room = ground === WHITE ? plate : inset(1);
  const scale = Math.min(room.width / image.width, room.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  g.imageSmoothingQuality = 'high';
  g.drawImage(
    image,
    0,
    0,
    image.width,
    image.height,
    room.x + (room.width - width) / 2,
    room.y + (room.height - height) / 2,
    width,
    height,
  );
}
