import { describe, expect, it } from 'vitest';
import { cityBuildings } from '../../../runtime/ar360.js';

// 360 度の絵の中の四角（画素）。y は上の端で、地平線は H / 2
type Rect = { x: number; y: number; w: number; h: number };
type Building = Rect & {
  row: string;
  tops: Rect[];
  windows: (Rect & { alpha: number })[];
};

const W = 2048;
const H = 1024;
const HORIZON = H / 2;
/** 地平線からの高さ（度） */
const degrees = (y: number) => ((HORIZON - y) / H) * 180;

describe('cityBuildings（街並みのビル。city-background.md の R2）', () => {
  const buildings: Building[] = cityBuildings(W, H);
  const rows = (['far', 'near'] as const).map((row) => buildings.filter((b) => b.row === row));

  it('毎回同じ街並みになる', () => {
    expect(cityBuildings(W, H)).toEqual(buildings);
  });

  it('奥の列を先に、手前の列を後に描く', () => {
    expect(buildings).toEqual(rows.flat());
  });

  it('どちらの列も、絵の左の端から右の端まですき間なく並ぶ（つなぎ目に切れ目が無い）', () => {
    for (const row of rows) {
      let x = 0;
      for (const b of row) {
        expect(b.x).toBe(x);
        // 1 棟の幅は 2〜10 度（細い柱や、1 枚の壁に見えない）
        expect((b.w / W) * 360).toBeGreaterThan(2);
        expect((b.w / W) * 360).toBeLessThan(10);
        x += b.w;
      }
      expect(x).toBe(W);
    }
  });

  it('地平線の上に立ち、屋上の物まで含めて見上げて 20 度に収まる（太陽・月は 36 度）', () => {
    for (const b of buildings) {
      expect(b.y + b.h).toBe(HORIZON);
      expect(degrees(b.y)).toBeGreaterThan(1.5);
      for (const top of [b, ...b.tops]) expect(degrees(top.y)).toBeLessThanOrEqual(20);
      for (const top of b.tops) {
        expect(top.y + top.h).toBe(b.y);
        expect(top.x).toBeGreaterThanOrEqual(b.x);
        expect(top.x + top.w).toBeLessThanOrEqual(b.x + b.w);
      }
    }
  });

  it('高さがそろわず、どの方角でも奥のビルが手前のビルの上に見える', () => {
    const [far, near] = rows as [Building[], Building[]];
    for (const row of rows) expect(new Set(row.map((b) => b.h)).size).toBeGreaterThan(15);
    for (let sector = 0; sector < 8; sector++) {
      const here = (b: Building) => Math.floor(((b.x + b.w / 2) / W) * 8) === sector;
      const highest = (row: Building[]) => Math.max(...row.filter(here).map((b) => b.h));
      expect(highest(far)).toBeGreaterThan(highest(near));
    }
  });

  it('窓はビルの壁の中に重ならずに並び、どの方角にも、付いている窓と付いていない所がある', () => {
    const lit = new Array(12).fill(0);
    for (const b of buildings) {
      const seen = new Set(b.windows.map((w) => `${w.x},${w.y}`));
      expect(seen.size).toBe(b.windows.length);
      let area = 0;
      for (const w of b.windows) {
        expect(w.x).toBeGreaterThan(b.x);
        expect(w.x + w.w).toBeLessThan(b.x + b.w);
        expect(w.y).toBeGreaterThan(b.y);
        expect(w.y + w.h).toBeLessThan(HORIZON);
        expect(w.alpha).toBeGreaterThan(0);
        expect(w.alpha).toBeLessThanOrEqual(1);
        area += w.w * w.h;
      }
      // 壁の半分より多くが光ると、ビルの形が見えなくなる
      expect(area).toBeLessThan((b.w * b.h) / 2);
      lit[Math.floor((b.x / W) * 12)] += b.windows.length;
    }
    for (const count of lit) expect(count).toBeGreaterThan(30);
  });
});
