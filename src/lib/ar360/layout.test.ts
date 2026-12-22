import { describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
import { type Placement, pickFreeAzimuth, placeObjects } from './layout';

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

  it('棚は同じ距離の弧に、1 段 4 個まで上の段から詰め、隣と 1.6 m・段は 2.3 m おきに並べる（決定 211）', () => {
    const shelf = { type: 'shelf', distance: 5 } as const;
    const six = placeObjects(objs(6), shelf);
    // 隣どうしの間（弦）が 1.6 m になる方角の間隔
    const gap = (2 * Math.asin(0.8 / 5) * 180) / Math.PI;
    expect(gap).toBeCloseTo(18.4, 1);
    const expected = [
      [360 - 1.5 * gap, 2],
      [360 - 0.5 * gap, 2],
      [0.5 * gap, 2],
      [1.5 * gap, 2],
      [360 - 0.5 * gap, -0.3],
      [0.5 * gap, -0.3],
    ];
    six.forEach((p, i) => {
      const [azimuth, height] = expected[i] as number[];
      expect(p.azimuth).toBeCloseTo(azimuth as number, 6);
      expect(p.distance).toBe(5);
      expect(p.height).toBe(height);
      expect(p.scale).toBe(1);
    });
    expect(six[0]?.azimuth).toBeCloseTo(332.4, 1);
    expect(six[1]?.azimuth).toBeCloseTo(350.8, 1);
    // 隣り合う物の間は 1.6 m
    const at = (p: Placement) => {
      const r = (p.azimuth * Math.PI) / 180;
      return [Math.sin(r) * p.distance, -Math.cos(r) * p.distance] as const;
    };
    const [ax, az] = at(six[0] as Placement);
    const [bx, bz] = at(six[1] as Placement);
    expect(Math.hypot(bx - ax, bz - az)).toBeCloseTo(1.6, 6);
    expect(placeObjects(objs(1), shelf)).toEqual([
      { azimuth: 0, distance: 5, height: 0, scale: 1 },
    ]);
    expect(placeObjects(objs(4), shelf).map((p) => p.height)).toEqual([0, 0, 0, 0]);
    // 5 個は 2 段目が 1 個だけで、正面に置く
    expect(placeObjects(objs(5), shelf)[4]).toEqual({
      azimuth: 0,
      distance: 5,
      height: -0.3,
      scale: 1,
    });
    const twelve = placeObjects(objs(12), { type: 'shelf', distance: 3 });
    expect(twelve.map((p) => p.height)).toEqual([
      3.9, 3.9, 3.9, 3.9, 1.6, 1.6, 1.6, 1.6, -0.7, -0.7, -0.7, -0.7,
    ]);
    expect(twelve[4]?.azimuth).toBeCloseTo(twelve[0]?.azimuth as number, 6);
    expect(twelve.every((p) => p.distance === 3)).toBe(true);
    // 近いほど方角の間隔は広がるが、90 度（4 個で一周に等間隔）までにする。広げすぎると両端が背中側で重なる
    expect(placeObjects(objs(4), { type: 'shelf', distance: 1.2 })[3]?.azimuth).toBeCloseTo(
      (3 * Math.asin(0.8 / 1.2) * 180) / Math.PI,
      6,
    );
    placeObjects(objs(4), { type: 'shelf', distance: 1 }).forEach((p, i) => {
      expect(p.azimuth).toBeCloseTo([225, 315, 45, 135][i] as number, 6);
    });
  });

  it('棚の最後の段が 3 個・3 段目が 1 個のときも、その段の中で正面を中心にそろえる', () => {
    const seven = placeObjects(objs(7), { type: 'shelf', distance: 5 });
    const gap = (2 * Math.asin(0.8 / 5) * 180) / Math.PI;
    expect(seven[4]?.azimuth).toBeCloseTo(360 - gap, 6);
    expect(seven[5]?.azimuth).toBe(0);
    expect(seven[6]?.azimuth).toBeCloseTo(gap, 6);
    expect(seven.slice(4).every((p) => p.height === -0.3)).toBe(true);
    expect(placeObjects(objs(9), { type: 'shelf', distance: 5 })[8]).toEqual({
      azimuth: 0,
      distance: 5,
      height: -0.7,
      scale: 1,
    });
  });

  it('棚でも高さ・大きさの上書きが効き、方角は棚のまま', () => {
    const objects = objs(5);
    objects[0] = { ...objects[0], height: 2.5, scale: 1.5 } as Obj;
    const first = placeObjects(objects, { type: 'shelf', distance: 5 })[0] as Placement;
    expect(first.azimuth).toBeCloseTo(360 - (3 * Math.asin(0.8 / 5) * 180) / Math.PI, 6);
    expect(first.height).toBe(2.5);
    expect(first.scale).toBe(1.5);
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

  it('ばらばらは、どの 2 つも方角で 180÷個数 度以上離す', () => {
    const gap = (a: number, b: number) => {
      const d = Math.abs(a - b) % 360;
      return Math.min(d, 360 - d);
    };
    let closest = 360;
    for (let n = 2; n <= 12; n++) {
      for (let seed = 0; seed < 200; seed++) {
        const a = placeObjects(objs(n), { type: 'scatter', distance: 5, seed });
        const az = a.map((p) => p.azimuth);
        for (let i = 0; i < n; i++) {
          const ai = az[i] as number;
          expect(ai).toBeGreaterThanOrEqual(0);
          expect(ai).toBeLessThan(360);
          for (let j = i + 1; j < n; j++) {
            const g = gap(ai, az[j] as number);
            expect(g).toBeGreaterThanOrEqual(180 / n - 1e-9);
            closest = Math.min(closest, g - 180 / n);
          }
        }
      }
    }
    // 空いている方角の端まで使う（離しすぎていない）
    expect(closest).toBeLessThan(0.5);
  });

  it('ばらばらの 2 個目は 1 個目から 90 度以上離れた半周のどこかに置く（種ごとに違う）', () => {
    const second = new Set<number>();
    for (let seed = 0; seed < 50; seed++) {
      const [a, b] = placeObjects(objs(2), { type: 'scatter', distance: 5, seed }) as [
        Placement,
        Placement,
      ];
      const d = (((b.azimuth - a.azimuth) % 360) + 360) % 360;
      expect(d).toBeGreaterThanOrEqual(90);
      expect(d).toBeLessThanOrEqual(270);
      second.add(Math.floor((d - 90) / 45));
    }
    expect([...second].sort()).toEqual([0, 1, 2, 3]);
  });

  it('空いている方角は、離れた範囲を順につないだ中で u の位置を選ぶ', () => {
    // 0 度と 180 度から 45 度ずつ離すと、45〜135 度と 225〜315 度が空く
    expect(pickFreeAzimuth([180, 0], 45, 0)).toBe(45);
    expect(pickFreeAzimuth([180, 0], 45, 0.25)).toBe(90);
    // ちょうど真ん中は 2 つ目の範囲の始まり
    expect(pickFreeAzimuth([180, 0], 45, 0.5)).toBe(225);
    expect(pickFreeAzimuth([180, 0], 45, 0.75)).toBe(270);
    // 最後の範囲は 360 度をまたいでもよい
    expect(pickFreeAzimuth([300], 90, 0)).toBe(30);
    expect(pickFreeAzimuth([300], 90, 0.5)).toBe(120);
    expect(pickFreeAzimuth([], 30, 0.5)).toBe(180);
  });

  it('空きが無ければ（幅 0 の範囲しか残らないとき）一周の中から選ぶ', () => {
    expect(pickFreeAzimuth([0, 180], 90, 0.5)).toBe(180);
    expect(pickFreeAzimuth([0, 180], 90, 0.25)).toBe(90);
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
