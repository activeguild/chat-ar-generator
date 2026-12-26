// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

function read(path: string) {
  const { width, height, data } = PNG.sync.read(readFileSync(path));
  const pixel = (x: number, y: number) => [...data.subarray((y * width + x) * 4).subarray(0, 4)];
  const right = width - 1;
  const bottom = height - 1;
  const corners = [pixel(0, 0), pixel(right, 0), pixel(0, bottom), pixel(right, bottom)];
  let lowestAlpha = 255;
  for (let i = 3; i < data.length; i += 4) lowestAlpha = Math.min(lowestAlpha, data.readUInt8(i));
  return { width, height, corners, lowestAlpha };
}

describe('アプリの絵の背景', () => {
  it.each(['public/logo.png', 'src/app/icon.png'])('%s は四隅が透過している', (path) => {
    expect(read(path).corners.map(([, , , alpha]) => alpha)).toEqual([0, 0, 0, 0]);
  });

  it('タブのアイコンは 512px の正方形', () => {
    expect(read('src/app/icon.png')).toMatchObject({ width: 512, height: 512 });
  });

  it('ホーム画面のアイコンは、透けない白い地の 180px の正方形（iOS は透過を黒く塗る）', () => {
    const icon = read('src/app/apple-icon.png');
    expect(icon).toMatchObject({ width: 180, height: 180, lowestAlpha: 255 });
    expect(icon.corners).toEqual(Array(4).fill([255, 255, 255, 255]));
  });
});
