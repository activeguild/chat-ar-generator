import { PNG } from 'pngjs';

// サービス・ルートのテストで受け付ける素材。中身は解析に要る形だけを持つ

function box(type: string, ...content: Buffer[]): Buffer {
  const body = Buffer.concat(content);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'ascii');
  return Buffer.concat([head, body]);
}

/**
 * 長さ seconds の MP4。codec は映像の符号化方式（avc1 = H.264、hvc1 = HEVC）。pad で大きさを足す。
 * fragmented なら断片に分けた形（moov に mvex を持つ）にする
 */
export function mp4File(seconds: number, codec = 'avc1', pad = 0, fragmented = false): Buffer {
  const mvhd = Buffer.alloc(20);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(1280 * 65536, 76);
  tkhd.writeUInt32BE(720 * 65536, 80);
  const hdlr = Buffer.alloc(24);
  hdlr.write('vide', 8, 'ascii');
  const stsdHead = Buffer.alloc(8);
  stsdHead.writeUInt32BE(1, 4);
  const stsd = box('stsd', stsdHead, box(codec, Buffer.alloc(8)));
  const trak = box(
    'trak',
    box('tkhd', tkhd),
    box('mdia', box('hdlr', hdlr), box('minf', box('stbl', stsd))),
  );
  return Buffer.concat([
    box('ftyp', Buffer.from('isom\0\0\0\0isomavc1', 'ascii')),
    box(
      'moov',
      box('mvhd', mvhd),
      trak,
      ...(fragmented ? [box('mvex', box('trex', Buffer.alloc(24)))] : []),
    ),
    box('mdat', Buffer.alloc(pad)),
  ]);
}

/** 44.1 kHz・128 kbps の MPEG-1 Layer III のフレームを並べた、seconds 秒を超えない最も長い MP3 */
export function mp3File(seconds: number): Buffer {
  const frame = Buffer.alloc(417);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  const count = Math.floor((seconds * 44100) / 1152);
  return Buffer.concat(Array.from({ length: count }, () => frame));
}

const pngs = new Map<string, Buffer>();

/**
 * 本物の PNG。detailed なら細かいまだら模様（特徴点が多い）、そうでなければ単色。
 * カバレッジを測りながらだと 1 枚に 0.3 秒ほどかかるので、同じ画像は作り直さない
 */
export function pngImage(width: number, height: number, detailed: boolean): Buffer {
  const key = `${width}x${height}-${detailed}`;
  const png = pngs.get(key) ?? drawPng(width, height, detailed);
  pngs.set(key, png);
  // 受け取ったテストが書き換えても、ほかのテストに響かないように写しを渡す
  return Buffer.from(png);
}

function drawPng(width: number, height: number, detailed: boolean): Buffer {
  const image = new PNG({ width, height });
  // 決まった並びの乱数（テストの結果を毎回同じにする）
  let seed = 1;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const cells = Array.from({ length: Math.ceil(width / 6) * Math.ceil(height / 6) }, random);
  for (let i = 0; i < width * height; i++) {
    const cell = Math.floor((i % width) / 6) + Math.floor(i / width / 6) * Math.ceil(width / 6);
    const v = detailed ? Math.round((cells[cell] as number) * 255) : 128;
    image.data.set([v, v, v, 255], i * 4);
  }
  return PNG.sync.write(image);
}
