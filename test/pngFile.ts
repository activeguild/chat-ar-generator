import { crc32, deflateSync } from 'node:zlib';

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function pngChunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

export function pngHeader(width: number, height: number, depth: number, interlace: number): Buffer {
  const body = Buffer.alloc(13);
  body.writeUInt32BE(width, 0);
  body.writeUInt32BE(height, 4);
  // 色の種類 6 は、不透明度つきの RGB
  body.set([depth, 6, 0, 0, interlace], 8);
  return pngChunk('IHDR', body);
}

export const PNG_END = pngChunk('IEND', Buffer.alloc(0));

/** raw は圧縮する前の画素。2 つの IDAT に分ける */
export function interlacedPng(width: number, height: number, raw: Buffer, depth = 8): Buffer {
  const data = deflateSync(raw);
  return Buffer.concat([
    PNG_SIGNATURE,
    pngHeader(width, height, depth, 1),
    pngChunk('IDAT', data.subarray(0, 5)),
    pngChunk('IDAT', data.subarray(5)),
    PNG_END,
  ]);
}
