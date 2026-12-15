export type Mp4Info = {
  /** 長さ（秒）。断片に分けた MP4 で長さをどこにも持たないものは null（断片をすべて足すまで分からない） */
  seconds: number | null;
  /** 最初の映像のトラック。codec は stsd の最初の項目の種類（H.264 は avc1 / avc3） */
  video: { codec: string; width: number; height: number } | null;
};

type Box = { type: string; start: number; end: number };

/** data の from〜to にあるボックスを並べる。大きさが壊れていれば null */
function boxes(data: Buffer, from: number, to: number): Box[] | null {
  const found: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = data.readUInt32BE(offset);
    const type = data.toString('ascii', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      // largesize: 種類の後ろに 64 ビットの大きさが続く
      if (offset + 16 > to) return null;
      size = Number(data.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) return null;
    found.push({ type, start: offset + header, end: offset + size });
    offset += size;
  }
  return found;
}

function child(data: Buffer, parent: Box, type: string): Box | undefined {
  return boxes(data, parent.start, parent.end)?.find((b) => b.type === type);
}

function path(data: Buffer, parent: Box, types: string[]): Box | undefined {
  let current: Box | undefined = parent;
  for (const type of types) {
    if (current === undefined) return undefined;
    current = child(data, current, type);
  }
  return current;
}

/** 4 バイトか 8 バイト（version 1）の数を読む */
function readLength(data: Buffer, at: number, long: boolean): number {
  return long ? Number(data.readBigUInt64BE(at)) : data.readUInt32BE(at);
}

function duration(data: Buffer, mvhd: Box): { timescale: number; units: number } | null {
  const long = data[mvhd.start] === 1;
  if (mvhd.end - mvhd.start < (long ? 32 : 20)) return null;
  const timescale = data.readUInt32BE(mvhd.start + (long ? 20 : 12));
  return timescale === 0
    ? null
    : { timescale, units: readLength(data, mvhd.start + (long ? 24 : 16), long) };
}

/**
 * 断片に分けた MP4（mvex を持つ）で mvhd の長さが 0 のときの長さ（mvhd と同じ単位）。mehd を読む。
 * mehd が無ければ、断片をすべて足すまで長さが分からないので null
 */
function fragmentedUnits(data: Buffer, mvex: Box): number | null {
  const mehd = child(data, mvex, 'mehd');
  if (mehd === undefined) return null;
  const long = data[mehd.start] === 1;
  if (mehd.end - mehd.start < (long ? 12 : 8)) return null;
  return readLength(data, mehd.start + 4, long);
}

function videoTrack(data: Buffer, trak: Box): Mp4Info['video'] {
  const hdlr = path(data, trak, ['mdia', 'hdlr']);
  if (hdlr === undefined || hdlr.end - hdlr.start < 12) return null;
  if (data.toString('ascii', hdlr.start + 8, hdlr.start + 12) !== 'vide') return null;
  let width = 0;
  let height = 0;
  const tkhd = child(data, trak, 'tkhd');
  if (tkhd !== undefined) {
    // 幅と高さは tkhd の最後の 8 バイト（16.16 の固定小数点）
    const at = tkhd.start + (data[tkhd.start] === 1 ? 88 : 76);
    if (at + 8 <= tkhd.end) {
      width = Math.round(data.readUInt32BE(at) / 65536);
      height = Math.round(data.readUInt32BE(at + 4) / 65536);
    }
  }
  let codec = '';
  const stsd = path(data, trak, ['mdia', 'minf', 'stbl', 'stsd']);
  // stsd は version・flags（4）と項目の数（4）の後に、最初の項目（大きさ 4 + 種類 4）が続く
  if (stsd !== undefined && stsd.start + 16 <= stsd.end) {
    codec = data.toString('ascii', stsd.start + 12, stsd.start + 16);
  }
  return { codec, width, height };
}

/** MP4 のボックスを読んで、長さと映像の符号化方式を返す。MP4 として読めなければ null */
export function mp4Info(data: Buffer): Mp4Info | null {
  if (data.length < 12 || data.toString('ascii', 4, 8) !== 'ftyp') return null;
  // QuickTime（MOV）は箱の形が似ているが、ブラウザによっては再生できないので MP4 とみなさない
  if (data.toString('ascii', 8, 12) === 'qt  ') return null;
  const top = boxes(data, 0, data.length);
  const moov = top?.find((b) => b.type === 'moov');
  if (moov === undefined) return null;
  const inside = boxes(data, moov.start, moov.end) ?? [];
  const mvhd = inside.find((b) => b.type === 'mvhd');
  if (mvhd === undefined) return null;
  const length = duration(data, mvhd);
  if (length === null) return null;
  const mvex = inside.find((b) => b.type === 'mvex');
  // 断片に分けた MP4 は mvhd の長さを 0 にすることがある。そのときだけ mehd を読む
  const units = mvex === undefined || length.units > 0 ? length.units : fragmentedUnits(data, mvex);
  const seconds = units === null ? null : units / length.timescale;
  const video =
    inside
      .filter((b) => b.type === 'trak')
      .map((t) => videoTrack(data, t))
      .find((v) => v !== null) ?? null;
  return { seconds, video };
}
