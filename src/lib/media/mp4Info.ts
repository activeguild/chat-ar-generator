export type Mp4Info = {
  /** 長さ（秒）。mvhd の長さが 0 か「分からない」（すべてのビットが 1）なら null */
  seconds: number | null;
  /**
   * 断片に分けた MP4（moov に mvex がある）か。断片の MP4 は mvhd の長さが本当の長さより短いことがあり、
   * 正しい長さは断片をすべて足すまで分からないので、受け付ける側で断る
   */
  fragmented: boolean;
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

function duration(data: Buffer, mvhd: Box): { timescale: number; units: number | null } | null {
  const long = data[mvhd.start] === 1;
  if (mvhd.end - mvhd.start < (long ? 32 : 20)) return null;
  const timescale = data.readUInt32BE(mvhd.start + (long ? 20 : 12));
  if (timescale === 0) return null;
  const at = mvhd.start + (long ? 24 : 16);
  const raw = long ? data.readBigUInt64BE(at) : BigInt(data.readUInt32BE(at));
  const unknown = raw === (long ? 0xffffffffffffffffn : 0xffffffffn);
  const units = Number(raw);
  return { timescale, units: unknown || units === 0 ? null : units };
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
  const seconds = length.units === null ? null : length.units / length.timescale;
  const fragmented = inside.some((b) => b.type === 'mvex');
  const video =
    inside
      .filter((b) => b.type === 'trak')
      .map((t) => videoTrack(data, t))
      .find((v) => v !== null) ?? null;
  return { seconds, fragmented, video };
}
