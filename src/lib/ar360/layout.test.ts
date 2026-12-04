import { describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
import { placeObjects } from './layout';

type Obj = Ar360Config['objects'][number];
const objs = (n: number, extra: Partial<Obj> = {}): Obj[] =>
  Array.from({ length: n }, () => ({ shape: 'box', color: '#FFFFFF', label: '', ...extra }));
const az = (ps: { azimuth: number }[]) => ps.map((p) => p.azimuth);

describe('placeObjects', () => {
  it('ぐるり一周は正面から右回りに等間隔・同じ距離・高さ 0・大きさ 1', () => {
    expect(placeObjects(objs(5), { type: 'ring', distance: 5 })).toEqual(
      [0, 72, 144, 216, 288].map((azimuth) => ({ azimuth, distance: 5, height: 0, scale: 1 })),
    );
  });

  it('正面に弧は幅の両端まで等間隔に並べ、左側は 360 未満の角度で表す', () => {
    expect(az(placeObjects(objs(3), { type: 'arc', distance: 4, width: 90 }))).toEqual([
      315, 0, 45,
    ]);
    expect(az(placeObjects(objs(2), { type: 'arc', distance: 4, width: 120 }))).toEqual([300, 60]);
    expect(placeObjects(objs(1), { type: 'arc', distance: 4, width: 90 })).toEqual([
      { azimuth: 0, distance: 4, height: 0, scale: 1 },
    ]);
  });

  it('正面に集めるは 60 度の弧', () => {
    expect(az(placeObjects(objs(3), { type: 'front', distance: 3 }))).toEqual([330, 0, 30]);
    expect(placeObjects(objs(1), { type: 'front', distance: 3 })[0]?.distance).toBe(3);
  });

  it('ばらばらは種が同じなら毎回同じ・違えば違う配置で、範囲に収まる', () => {
    const a = placeObjects(objs(12), { type: 'scatter', distance: 5, seed: 42 });
    expect(placeObjects(objs(12), { type: 'scatter', distance: 5, seed: 42 })).toEqual(a);
    expect(placeObjects(objs(12), { type: 'scatter', distance: 5, seed: 43 })).not.toEqual(a);
    for (const p of a) {
      expect(p.azimuth).toBeGreaterThanOrEqual(0);
      expect(p.azimuth).toBeLessThan(360);
      expect(p.distance).toBeGreaterThanOrEqual(3);
      expect(p.distance).toBeLessThanOrEqual(7);
      expect(p.height).toBeGreaterThanOrEqual(-0.5);
      expect(p.height).toBeLessThanOrEqual(1.5);
      expect(p.scale).toBe(1);
    }
    // 偏っていない（12 個が同じ場所に固まらない）
    expect(new Set(a.map((p) => Math.floor(p.azimuth / 90))).size).toBeGreaterThan(1);
    expect(new Set(a.map((p) => p.height)).size).toBe(12);
  });

  it('ばらばらの値は種 0 でも決まった数列から出す', () => {
    expect(placeObjects(objs(1), { type: 'scatter', distance: 10, seed: 0 })[0]).toEqual({
      azimuth: expect.closeTo(95.9145, 3),
      distance: expect.closeTo(6.0026, 3),
      height: expect.closeTo(-0.0535, 3),
      scale: 1,
    });
  });

  it('個別に指定は各オブジェクトの方角・距離・高さを使う（高さの既定は 0）', () => {
    expect(
      placeObjects(
        [
          { shape: 'box', color: '#FFFFFF', label: '', azimuth: 0, distance: 5 },
          {
            shape: 'box',
            color: '#FFFFFF',
            label: '',
            azimuth: 90,
            distance: 3,
            height: 2,
            scale: 0.5,
          },
        ],
        { type: 'manual' },
      ),
    ).toEqual([
      { azimuth: 0, distance: 5, height: 0, scale: 1 },
      { azimuth: 90, distance: 3, height: 2, scale: 0.5 },
    ]);
  });

  it('型で並べても、高さと大きさはオブジェクトごとに上書きできる', () => {
    const list = objs(2);
    list[0] = { ...list[0], height: 1.5, scale: 2 } as Obj;
    expect(placeObjects(list, { type: 'ring', distance: 5 })).toEqual([
      { azimuth: 0, distance: 5, height: 1.5, scale: 2 },
      { azimuth: 180, distance: 5, height: 0, scale: 1 },
    ]);
    const scattered = placeObjects([{ ...list[0], height: -2 } as Obj], {
      type: 'scatter',
      distance: 5,
      seed: 1,
    });
    expect(scattered[0]?.height).toBe(-2);
  });

  it('manual で方角・距離が無いときは正面・5 m（検証で弾くため通常は起きない）', () => {
    expect(placeObjects(objs(1), { type: 'manual' })).toEqual([
      { azimuth: 0, distance: 5, height: 0, scale: 1 },
    ]);
  });
});
