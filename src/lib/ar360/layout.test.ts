import { describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
import { type Placement, pickFreeAzimuth, placeObjects, resetsHeights } from './layout';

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

  it('らせんは正面の低い所から、右回りに一周しながら同じ高さずつ昇る', () => {
    expect(placeObjects(objs(4), { type: 'spiral', distance: 5 })).toEqual([
      { azimuth: 0, distance: 5, height: -0.5, scale: 1 },
      { azimuth: 90, distance: 5, height: 0.17, scale: 1 },
      { azimuth: 180, distance: 5, height: 0.83, scale: 1 },
      { azimuth: 270, distance: 5, height: 1.5, scale: 1 },
    ]);
    const twelve = placeObjects(objs(12), { type: 'spiral', distance: 20 });
    expect(az(twelve)).toEqual([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]);
    expect(twelve.map((p) => p.height)).toEqual([
      -0.5, -0.32, -0.14, 0.05, 0.23, 0.41, 0.59, 0.77, 0.95, 1.14, 1.32, 1.5,
    ]);
    expect(twelve.every((p) => p.distance === 20)).toBe(true);
  });

  it('らせんは、2 個なら下の端と上の端、1 個なら正面の高さ 0', () => {
    expect(placeObjects(objs(2), { type: 'spiral', distance: 3 })).toEqual([
      { azimuth: 0, distance: 3, height: -0.5, scale: 1 },
      { azimuth: 180, distance: 3, height: 0.64, scale: 1 },
    ]);
    expect(placeObjects(objs(1), { type: 'spiral', distance: 3 })).toEqual([
      { azimuth: 0, distance: 3, height: 0, scale: 1 },
    ]);
  });

  it('らせんの上の端は、近いほど低くする（1.5 m 以下で 0 m、5 m 以上で 1.5 m）', () => {
    const top = (distance: number) =>
      placeObjects(objs(4), { type: 'spiral', distance }).map((p) => p.height);
    expect(top(1)).toEqual([-0.5, -0.33, -0.17, 0]);
    expect(top(1.5)[3]).toBe(0);
    expect(top(2)[3]).toBe(0.21);
    expect(top(4.9)[3]).toBe(1.46);
    expect(top(5)[3]).toBe(1.5);
    expect(top(20)[3]).toBe(1.5);
  });

  it('らせんのいちばん大きい形は、距離 1.5 m 以上なら見上げても自分のラベルに重ならない', () => {
    // トーラスの結び目の外寸の半分は 0.7 m。ラベルの下の縁は物の中心から 0.8 m 上（runtime/ar360.js の makeLabel）
    for (let distance = 1.5; distance <= 20; distance += 0.1) {
      for (const { height } of placeObjects(objs(12), { type: 'spiral', distance })) {
        const shapeTop =
          Math.atan2(height, distance) + Math.asin(0.7 / Math.hypot(height, distance));
        expect(shapeTop).toBeLessThan(Math.atan2(height + 0.8, distance));
      }
    }
  });

  it('らせんでも、高さと大きさを上書きした物だけが変わる', () => {
    const list = objs(4);
    list[1] = { ...list[1], height: 0, scale: 2 } as Obj;
    expect(placeObjects(list, { type: 'spiral', distance: 5 })).toEqual([
      { azimuth: 0, distance: 5, height: -0.5, scale: 1 },
      { azimuth: 90, distance: 5, height: 0, scale: 2 },
      { azimuth: 180, distance: 5, height: 0.83, scale: 1 },
      { azimuth: 270, distance: 5, height: 1.5, scale: 1 },
    ]);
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

describe('resetsHeights（並べ方を変えるとき、オブジェクトごとの高さを外すか）', () => {
  it.each([
    ['ring', 'spiral', true],
    ['manual', 'spiral', true],
    ['manual', 'ring', true],
    ['manual', 'scatter', true],
    // 同じ型のまま・ほかの型どうしでは、わざと付けた高さを残す
    ['spiral', 'spiral', false],
    ['spiral', 'ring', false],
    ['ring', 'arc', false],
    // 「個別に指定」は高さも 1 つずつ決める
    ['spiral', 'manual', false],
    ['manual', 'manual', false],
  ] as const)('%s から %s は %s', (from, to, expected) => {
    expect(resetsHeights(from, to)).toBe(expected);
  });
});
