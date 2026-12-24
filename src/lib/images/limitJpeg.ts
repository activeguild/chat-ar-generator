/**
 * 読む手間（走査ごとの「成分の数 × (全部のマスを回る手間 + たどる係数の数)」の合計）の上限。
 * 読むのにかかる時間は「画素の数 × この量」で決まる。ふつうのプログレッシブの JPEG は 600 前後、CMYK でも 1000 前後
 */
const MAX_WORK = 1500;
/** 全部のマスを 1 回まわる手間が、係数いくつ分か（jpeg-js で測った時間から） */
const PASS_WORK = 10;
const MAX_COMPONENTS = 4;
const LAST_COEFFICIENT = 63;

const SOF_PROGRESSIVE = 0xc2;
const DHT = 0xc4;
const EOI = 0xd9;
const SOS = 0xda;
const DQT = 0xdb;
const DRI = 0xdd;
const APP0 = 0xe0;
const APP14 = 0xee;
const APP15 = 0xef;
const COM = 0xfe;

type Segment = { marker: number; bytes: Buffer };

const isFrame = (marker: number) => marker >= 0xc0 && marker <= SOF_PROGRESSIVE;

/** 走査の画素のデータの終わり。0xFF の後が 00（埋め草）と D0〜D7（区切り）なら、まだ途中 */
function scanEnd(data: Buffer, from: number): number {
  let at = from;
  while (at < data.length) {
    const next = data[at + 1] as number;
    if (data[at] === 0xff && next !== 0 && !(next >= 0xd0 && next <= 0xd7)) return at;
    at += 1;
  }
  return data.length;
}

/** 画素を読むのに要る部分だけを順に取り出す。EXIF・コメントと、終わりの後に付いた動画などは外れる */
function segments(data: Buffer): Segment[] {
  const found: Segment[] = [];
  let at = 2;
  for (;;) {
    // マーカーの前の 0xFF は埋め草として何個でも入れてよい
    while (data[at] === 0xff && data[at + 1] === 0xff) at += 1;
    if (data[at] === 0xff && data[at + 1] === EOI) return found;
    if (data[at] !== 0xff || at + 4 > data.length) throw new Error('JPEG が途中で終わっています');
    const marker = data[at + 1] as number;
    const next = at + 2 + data.readUInt16BE(at + 2);
    const end = marker === SOS ? scanEnd(data, next) : next;
    // APP14（Adobe）が無いと、jpeg-js は CMYK の画像を読めない
    if (isFrame(marker) || [DHT, SOS, DQT, DRI, APP14].includes(marker)) {
      found.push({ marker, bytes: data.subarray(at, end) });
    } else if (marker !== COM && !(marker >= APP0 && marker <= APP15)) {
      throw new Error(`JPEG に読めない区切りがあります: ${marker.toString(16)}`);
    }
    at = end;
  }
}

/** 走査 1 回の、1 マスあたりの手間。規格に合わない走査は例外にする */
function scanWork(scan: Buffer, progressive: boolean): number {
  // FF DA・長さ 2・成分の数 1・成分ごとに 2（番号と表）・始まりの係数 1・終わりの係数 1
  // jpeg-js は長さの欄を見ずに読む。長さが合わないと、ここで見たのと違う値で読まれる
  const count = scan[4] ?? 0;
  const ids = new Set(Array.from({ length: count }, (_, i) => scan[5 + i * 2]));
  const start = scan[5 + count * 2] as number;
  const end = scan[6 + count * 2] as number;
  const wrong =
    count === 0 ||
    count > MAX_COMPONENTS ||
    scan.readUInt16BE(2) !== 6 + count * 2 ||
    ids.size !== count ||
    start > end ||
    end > LAST_COEFFICIENT ||
    (progressive && start > 0 && count > 1);
  if (wrong) throw new Error('JPEG の走査の形が正しくありません');
  if (!progressive) return count * (PASS_WORK + LAST_COEFFICIENT + 1);
  return start === 0 ? count * (PASS_WORK + 1) : PASS_WORK + end - start + 1;
}

/**
 * jpeg-js に渡す JPEG。小さなファイルで、読むのに何分もかかる・メモリを使い切るように細工されたものは
 * 例外にする。jpeg-js は画素の数とメモリの一部には上限を付けるが、走査の重ね方と、幅や高さが 0 の画像には付けない
 */
export function limitJpeg(data: Buffer): Buffer {
  const found = segments(data);
  const frames = found.filter(({ marker }) => isFrame(marker));
  const [frame] = frames;
  // FF C0・長さ 2・精度 1・高さ 2・幅 2・成分の数 1
  if (
    frame === undefined ||
    frames.length > 1 ||
    frame.bytes.length < 10 ||
    frame.bytes.readUInt16BE(5) === 0 ||
    frame.bytes.readUInt16BE(7) === 0 ||
    (frame.bytes[9] as number) > MAX_COMPONENTS ||
    frame.bytes.length !== 10 + (frame.bytes[9] as number) * 3
  ) {
    throw new Error('JPEG の画像の形が正しくありません');
  }
  const scans = found.filter(({ marker }) => marker === SOS);
  const progressive = frame.marker === SOF_PROGRESSIVE;
  const work = scans.reduce((sum, { bytes }) => sum + scanWork(bytes, progressive), 0);
  if (work > MAX_WORK) throw new Error('JPEG の走査が多すぎます');

  const jpeg = Buffer.concat([
    data.subarray(0, 2),
    ...found.map(({ bytes }) => bytes),
    Buffer.from([0xff, EOI]),
  ]);
  // jpeg-js は、崩れた区切りを独自に読み飛ばすことがある。表の中などに隠した走査を拾われないよう、
  // 渡すデータに出てくる並びの数が、ここでたどった数と同じことを確かめる
  let hidden = -scans.length - 1;
  for (let at = jpeg.indexOf(0xff); at !== -1; at = jpeg.indexOf(0xff, at + 1)) {
    const next = jpeg[at + 1] as number;
    if (next === SOS || isFrame(next)) hidden += 1;
  }
  if (hidden !== 0) throw new Error('JPEG の区切りの中に、別の走査があります');
  return jpeg;
}
