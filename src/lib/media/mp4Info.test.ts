import { describe, expect, it } from 'vitest';
import { mp4Info } from './mp4Info';

// MP4 のボックス（大きさ 4 バイト + 種類 4 バイト + 中身）
function box(type: string, ...content: Buffer[]): Buffer {
  const body = Buffer.concat(content);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'ascii');
  return Buffer.concat([head, body]);
}

const ftyp = () => box('ftyp', Buffer.from('isom\0\0\0\0isomavc1', 'ascii'));

function mvhd(timescale: number, duration: number, version = 0): Buffer {
  if (version === 1) {
    const b = Buffer.alloc(32);
    b.writeUInt8(1, 0);
    b.writeUInt32BE(timescale, 20);
    b.writeBigUInt64BE(BigInt(duration), 24);
    return box('mvhd', b);
  }
  const b = Buffer.alloc(20);
  b.writeUInt32BE(timescale, 12);
  b.writeUInt32BE(duration, 16);
  return box('mvhd', b);
}

function tkhd(width: number, height: number, version = 0): Buffer {
  const at = version === 1 ? 88 : 76;
  const b = Buffer.alloc(at + 8);
  b.writeUInt8(version, 0);
  b.writeUInt32BE(width * 65536, at);
  b.writeUInt32BE(height * 65536, at + 4);
  return box('tkhd', b);
}

function hdlr(handler: string): Buffer {
  const b = Buffer.alloc(24);
  b.write(handler, 8, 'ascii');
  return box('hdlr', b);
}

function stsd(codec: string): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(1, 4);
  return box('stsd', head, box(codec, Buffer.alloc(8)));
}

function trak(handler: string, codec: string, width = 1280, height = 720, version = 0): Buffer {
  return box(
    'trak',
    tkhd(width, height, version),
    box('mdia', hdlr(handler), box('minf', box('stbl', stsd(codec)))),
  );
}

describe('mp4Info', () => {
  it('長さ（秒）と映像の符号化方式・大きさを読む', () => {
    const file = Buffer.concat([
      ftyp(),
      box('mdat', Buffer.alloc(16)),
      box('moov', mvhd(1000, 45_000), trak('soun', 'mp4a'), trak('vide', 'avc1')),
    ]);
    expect(mp4Info(file)).toEqual({
      seconds: 45,
      fragmented: false,
      video: { codec: 'avc1', width: 1280, height: 720 },
    });
  });

  it('64 ビットの長さ（version 1）と 64 ビットの大きさのボックスを読む', () => {
    const moov = box('moov', mvhd(600, 36_000, 1), trak('vide', 'hvc1', 1920, 1080, 1));
    // largesize: 大きさの欄が 1 で、種類の後ろに 8 バイトの大きさが続く
    const large = Buffer.alloc(16 + 4);
    large.writeUInt32BE(1, 0);
    large.write('free', 4, 'ascii');
    large.writeBigUInt64BE(BigInt(large.length), 8);
    expect(mp4Info(Buffer.concat([ftyp(), large, moov]))).toEqual({
      seconds: 60,
      fragmented: false,
      video: { codec: 'hvc1', width: 1920, height: 1080 },
    });
  });

  it('最後のボックスの大きさが 0（ファイルの終わりまで）でも読む', () => {
    const moov = box('moov', mvhd(1, 10), trak('vide', 'avc3'));
    moov.writeUInt32BE(0, 0);
    expect(mp4Info(Buffer.concat([ftyp(), moov]))?.video?.codec).toBe('avc3');
  });

  it('映像のトラックが無ければ video は null', () => {
    const file = Buffer.concat([ftyp(), box('moov', mvhd(1000, 5000), trak('soun', 'mp4a'))]);
    expect(mp4Info(file)).toEqual({ seconds: 5, fragmented: false, video: null });
  });

  it('断片に分けた MP4（moov に mvex がある）は fragmented にし、長さは mvhd だけから読む', () => {
    const trex = () => box('mvex', box('trex', Buffer.alloc(24)));
    const withLength = Buffer.concat([
      ftyp(),
      box('moov', mvhd(1000, 30_000), trak('vide', 'avc1'), trex()),
    ]);
    expect(mp4Info(withLength)).toEqual({
      seconds: 30,
      fragmented: true,
      video: { codec: 'avc1', width: 1280, height: 720 },
    });
    // mehd は読まない（断片の MP4 は断るので、長さを足し合わせる必要が無い）
    const mehd = Buffer.alloc(8);
    mehd.writeUInt32BE(90_000, 4);
    const withMehd = Buffer.concat([
      ftyp(),
      box('moov', mvhd(1000, 0), trak('vide', 'avc1'), box('mvex', box('mehd', mehd))),
    ]);
    expect(mp4Info(withMehd)).toMatchObject({ seconds: null, fragmented: true });
  });

  it('mvhd の長さが 0 か「分からない」（すべてのビットが 1）なら、長さを null にする', () => {
    const zero = Buffer.concat([ftyp(), box('moov', mvhd(1000, 0), trak('vide', 'avc1'))]);
    expect(mp4Info(zero)).toEqual({
      seconds: null,
      fragmented: false,
      video: { codec: 'avc1', width: 1280, height: 720 },
    });
    const unknown32 = Buffer.concat([
      ftyp(),
      box('moov', mvhd(1000, 0xffffffff), trak('vide', 'avc1')),
    ]);
    expect(mp4Info(unknown32)?.seconds).toBeNull();
    const unknown64 = Buffer.concat([
      ftyp(),
      box('moov', mvhd(1000, Number.MAX_SAFE_INTEGER, 1), trak('vide', 'avc1')),
    ]);
    unknown64.writeBigUInt64BE(0xffffffffffffffffn, unknown64.indexOf('mvhd') + 4 + 24);
    expect(mp4Info(unknown64)?.seconds).toBeNull();
    // 1 つ手前の値は長さとして読む
    expect(
      mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 0xfffffffe), trak('vide', 'avc1'))]))
        ?.seconds,
    ).toBe(0xfffffffe);
  });

  it('MP4 でないもの・moov や mvhd の無いもの・壊れたボックスは null', () => {
    expect(mp4Info(Buffer.from('not a video file at all'))).toBeNull();
    expect(mp4Info(Buffer.alloc(4))).toBeNull();
    expect(mp4Info(Buffer.concat([ftyp(), box('mdat', Buffer.alloc(4))]))).toBeNull();
    // QuickTime（MOV）は中の形が似ていても MP4 として受け付けない
    const mov = box('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'ascii'));
    const movie = box('moov', mvhd(1000, 5000), trak('vide', 'avc1'));
    expect(mp4Info(Buffer.concat([mov, movie]))).toBeNull();
    expect(mp4Info(Buffer.concat([ftyp(), movie]))).not.toBeNull();
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', trak('vide', 'avc1'))]))).toBeNull();
    // 中身より大きいと書かれたボックス
    const broken = box('moov', mvhd(1000, 1000));
    broken.writeUInt32BE(broken.length + 100, 0);
    expect(mp4Info(Buffer.concat([ftyp(), broken]))).toBeNull();
    // 8 バイトより小さいと書かれたボックス
    const tiny = box('moov', mvhd(1000, 1000));
    tiny.writeUInt32BE(4, 0);
    expect(mp4Info(Buffer.concat([ftyp(), tiny]))).toBeNull();
    // 64 ビットの大きさの欄が途中で切れている
    const cut = Buffer.alloc(12);
    cut.writeUInt32BE(1, 0);
    cut.write('free', 4, 'ascii');
    expect(mp4Info(Buffer.concat([ftyp(), cut]))).toBeNull();
    // moov の中のボックスが壊れている
    const inner = mvhd(1000, 1000);
    inner.writeUInt32BE(inner.length + 4, 0);
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', inner)]))).toBeNull();
    // 時間の単位が 0
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(0, 1000))]))).toBeNull();
  });

  it('映像のトラックの中身が欠けていれば、その欄を読まない（符号化方式が分からない）', () => {
    const noStsd = box('trak', tkhd(640, 480), box('mdia', hdlr('vide')));
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 3), noStsd)]))).toEqual({
      seconds: 3,
      fragmented: false,
      video: { codec: '', width: 640, height: 480 },
    });
    const noTkhd = box('trak', box('mdia', hdlr('vide'), box('minf', box('stbl', stsd('avc1')))));
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 3), noTkhd)]))).toEqual({
      seconds: 3,
      fragmented: false,
      video: { codec: 'avc1', width: 0, height: 0 },
    });
    const noHdlr = box('trak', tkhd(640, 480), box('mdia'));
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 3), noHdlr)]))?.video).toBeNull();
    const shortBoxes = box(
      'trak',
      box('tkhd', Buffer.alloc(4)),
      box('mdia', hdlr('vide'), box('minf', box('stbl', box('stsd', Buffer.alloc(4))))),
    );
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 3), shortBoxes)]))).toEqual({
      seconds: 3,
      fragmented: false,
      video: { codec: '', width: 0, height: 0 },
    });
    const shortHdlr = box('trak', box('mdia', box('hdlr', Buffer.alloc(4))));
    expect(mp4Info(Buffer.concat([ftyp(), box('moov', mvhd(1, 3), shortHdlr)]))?.video).toBeNull();
    const shortMvhd = box('moov', box('mvhd', Buffer.alloc(8)));
    expect(mp4Info(Buffer.concat([ftyp(), shortMvhd]))).toBeNull();
  });
});
