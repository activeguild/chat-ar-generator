import { describe, expect, it } from 'vitest';
import { drawSunOrMoon } from '../../../runtime/ar360.js';

const W = 2048;
const H = 1024;

/** 描いた形の、絵の中の横の範囲 [左, 右]（左右の端で切られる分も含む） */
type Drawn = { left: number; right: number; top: number; bottom: number };

/** 太陽・月を描かせて、塗った四角（光）と丸（月の本体）の場所を集める */
function draw(celestial: 'sun' | 'moon', celestialAzimuth: number) {
  const glows: Drawn[] = [];
  const discs: Drawn[] = [];
  const centers: number[] = [];
  const g = {
    fillStyle: '',
    createRadialGradient: (x: number) => {
      centers.push(x);
      return { addColorStop: () => {} };
    },
    fillRect: (x: number, y: number, w: number, h: number) =>
      glows.push({ left: x, right: x + w, top: y, bottom: y + h }),
    beginPath: () => {},
    arc: (x: number, y: number, r: number) =>
      discs.push({ left: x - r, right: x + r, top: y - r, bottom: y + r }),
    fill: () => {},
  };
  drawSunOrMoon(g as unknown as CanvasRenderingContext2D, W, H, { celestial, celestialAzimuth });
  return { glows, discs, centers };
}

/** 絵の中に見える横幅の合計（左右の端はつながっているので、欠けていなければ形の幅と同じになる） */
const seen = (shapes: Drawn[]) =>
  shapes.reduce((sum, s) => sum + Math.max(0, Math.min(W, s.right) - Math.max(0, s.left)), 0);

describe('drawSunOrMoon（後ろの太陽・月。celestial-behind.md）', () => {
  it.each([
    ['ちょうど後ろ', 180],
    ['右の端にかかる方角', 170],
    ['左の端にかかる方角', 190],
    ['端に少しだけかかる方角', 153],
    ['正面', 0],
    ['端にかからない方角', 90],
  ])('%s（%i 度）でも、太陽の光が欠けない', (_, azimuth) => {
    expect(seen(draw('sun', azimuth).glows)).toBeCloseTo(320);
  });

  it.each([180, 178, 182, 165, 195, 0])('%i 度でも、月の光と本体が欠けない', (azimuth) => {
    const { glows, discs } = draw('moon', azimuth);
    expect(seen(glows)).toBeCloseTo(220);
    expect(seen(discs)).toBeCloseTo(52);
  });

  it('後ろの太陽は、絵の左の端と右の端を中心に、同じ高さで描く', () => {
    const { glows, centers } = draw('sun', 180);
    expect(centers).toEqual(expect.arrayContaining([0, W]));
    expect(new Set(glows.map((s) => s.top)).size).toBe(1);
  });

  it('光の中心は、塗る四角の中心と同じ', () => {
    const { glows, centers } = draw('moon', 170);
    expect(centers).toEqual(glows.map((s) => (s.left + s.right) / 2));
  });

  it('正面の太陽は絵の中央にある（いままでと同じ）', () => {
    const visible = draw('sun', 0).glows.filter((s) => s.right > 0 && s.left < W);
    expect(visible).toEqual([
      { left: 1024 - 160, right: 1024 + 160, top: H * 0.3 - 160, bottom: H * 0.3 + 160 },
    ]);
  });
});
