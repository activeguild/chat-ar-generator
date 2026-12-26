import { describe, expect, it, vi } from 'vitest';
import { createAmbient, placeAroundImage } from '../../../runtime/ambient.js';
import { AMBIENT_TYPES } from '../ar360/config';

// three には型定義を入れていないので、文字列で読み込み、使う所だけの型を付ける
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);
type Drawn = {
  instanceMatrix?: { array: Float32Array };
  geometry: { getAttribute: (name: string) => { array: Float32Array } };
};

// jsdom の canvas は描けないので、粒の絵を描く呼び出しはすべて受け流す
function stubCanvas() {
  const gradient = { addColorStop: () => {} };
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      target[key] ?? (key.startsWith('create') ? () => gradient : () => {}),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
}

/** 粒の位置（点の演出は頂点、板の演出は 1 枚ごとの行列、ホタルは 1 匹ごとの位置） */
function positions(object: { children: Drawn[] }): number[] {
  const child = object.children[0] as Drawn;
  const { geometry } = child;
  const spots = child.instanceMatrix ?? geometry.getAttribute('spot');
  return [...(spots ?? geometry.getAttribute('position')).array];
}

/** 画面の上が up を向く、見る人の向き */
const facing = (up: unknown) =>
  new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);

const create = (type: string, reduceMotion: boolean, amount = 'few') => {
  stubCanvas();
  const ambient = createAmbient(THREE, { type, colors: ['#ffffff'], amount }, { reduceMotion });
  if (!ambient) throw new Error(`${type} を作れない`);
  return ambient;
};

// rain・snow は点、fireflies は明滅する点、shootingStars は光の筋、confetti・lanterns・butterflies は板・立体で、動かす処理が別
describe.each([
  'rain',
  'snow',
  'fireflies',
  'shootingStars',
  'confetti',
  'lanterns',
  'butterflies',
  'rosePetals',
  'feathers',
  'balloons',
])('周囲の演出 %s', (type) => {
  it('視差効果を減らす設定では、最初のフレームの進みが 0 秒でも、置いた後は動かない', () => {
    const ambient = create(type, true);
    const before = positions(ambient.object);
    ambient.update(0, undefined);
    const placed = positions(ambient.object);
    expect(placed).not.toEqual(before); // 粒は散らばって置かれる
    ambient.update(0.05, undefined);
    ambient.update(0.05, undefined);
    expect(positions(ambient.object)).toEqual(placed);
  });

  it('ふつうの設定では動き続ける', () => {
    const ambient = create(type, false);
    ambient.update(0, undefined);
    const placed = positions(ambient.object);
    // 流れ星は、1 本も流れていない間がある。間の最大（7 秒）より長く進めて、動いたコマがあることを見る
    let moved = false;
    for (let t = 0; t < 8; t += 0.05) {
      ambient.update(0.05, undefined);
      moved ||= positions(ambient.object).some((v, i) => v !== placed[i]);
    }
    expect(moved).toBe(true);
  });
});

describe('ランタン（docs/specs/ambient-lantern.md）', () => {
  type Lantern = { x: number; y: number; z: number; size: number; up: number };
  const build = (amount: string, colors = ['#ffffff'], reduceMotion = false) => {
    stubCanvas();
    const ambient = createAmbient(THREE, { type: 'lanterns', colors, amount }, { reduceMotion });
    if (!ambient) throw new Error('ランタンを作れない');
    return ambient;
  };
  /** 本体の位置・大きさ・上向きか（行列の 2 列目が上の向き） */
  const lanterns = (ambient: ReturnType<typeof build>): Lantern[] => {
    const m = positions(ambient.object);
    return Array.from({ length: m.length / 16 }, (_, i) => {
      const at = (k: number) => m[i * 16 + k] as number;
      const size = Math.hypot(at(4), at(5), at(6));
      return { x: at(12), y: at(13), z: at(14), size, up: size === 0 ? 1 : at(5) / size };
    });
  };

  it.each([
    ['few', 24],
    ['normal', 48],
    ['many', 90],
  ])('量 %s では %i 個（決定 2）', (amount, count) => {
    const ambient = build(amount);
    ambient.update(0, undefined);
    expect(lanterns(ambient)).toHaveLength(count);
  });

  it('体験する人から 3.5〜12 m（外側は横の揺れの分だけ越える）に置き、いつもほぼ上を向く（R2・決定 4）', () => {
    const ambient = build('many');
    for (let i = 0; i < 4000; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      for (const { x, z, up } of lanterns(ambient)) {
        const far = Math.hypot(x, z);
        expect(far).toBeGreaterThanOrEqual(3.5);
        expect(far).toBeLessThan(12 + 0.5);
        expect(up).toBeGreaterThan(0.98);
      }
    }
  });

  it('毎秒 0.15〜0.35 m で昇る（決定 3）', () => {
    const ambient = build('many');
    ambient.update(0, undefined);
    const before = lanterns(ambient);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    const after = lanterns(ambient);
    // 上の端を越えて下から出直したものは除く
    const climbed = after.map((l, i) => l.y - (before[i] as Lantern).y).filter((d) => d > -5);
    expect(climbed.length).toBeGreaterThan(60);
    for (const d of climbed) {
      expect(d).toBeGreaterThan(0.149);
      expect(d).toBeLessThan(0.351);
    }
  });

  it('下の端と上の端では小さく、間では元の大きさ（R4）', () => {
    const ambient = build('many');
    for (let i = 0; i < 1200; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      for (const { y, size } of lanterns(ambient)) {
        if (y < -1.4 || y > 7.8) expect(size).toBeLessThan(0.3);
        if (y > -0.5 && y < 7) expect(size).toBeCloseTo(1, 5);
      }
    }
  });

  it('明るさは 8 割〜元の色の間で揺らぎ、どのランタンも 1 往復に 3 秒以上かける（R3・決定 6）', () => {
    const ambient = build('few');
    const body = ambient.object.children[0] as unknown as {
      instanceColor: { array: Float32Array };
    };
    const series: number[][] = Array.from({ length: 24 }, () => []);
    for (let i = 0; i < 400; i++) {
      ambient.update(0.05, undefined);
      for (const [k, values] of series.entries()) {
        values.push(body.instanceColor.array[k * 3] as number);
      }
    }
    for (const values of series) {
      expect(Math.min(...values)).toBeGreaterThan(0.799);
      expect(Math.min(...values)).toBeLessThan(0.81);
      expect(Math.max(...values)).toBeGreaterThan(0.99);
      expect(Math.max(...values)).toBeLessThan(1.001);
      const peaks = values.flatMap((v, i) =>
        i > 0 && v > (values[i - 1] as number) && v >= (values[i + 1] ?? 2) ? [i * 0.05] : [],
      );
      expect(peaks.length).toBeGreaterThan(1);
      for (let i = 1; i < peaks.length; i++) {
        expect((peaks[i] as number) - (peaks[i - 1] as number)).toBeGreaterThan(2.9);
      }
    }
  });

  it('高さ 0.65 m・幅 0.5 m の形で、側面は口に近い下ほど明るい（R3・決定 2）', () => {
    const { geometry } = build('few').object.children[0] as unknown as Drawn;
    const at = geometry.getAttribute('position').array;
    const tint = geometry.getAttribute('color').array;
    const points = Array.from({ length: at.length / 3 }, (_, i) => ({
      r: Math.hypot(at[i * 3] as number, at[i * 3 + 2] as number),
      y: at[i * 3 + 1] as number,
      light: tint[i * 3] as number,
    }));
    const ys = points.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.65, 2);
    expect(Math.max(...points.map((p) => p.r)) * 2).toBeCloseTo(0.5, 2);
    // 口の縁（暗い輪）より上の側面を、下から順に見る
    const side = points.filter((p) => p.y > -0.31 && p.r > 0.175).sort((a, b) => a.y - b.y);
    const top = points.filter((p) => p.y > 0.3);
    for (let i = 1; i < side.length; i++) {
      expect((side[i] as { light: number }).light).toBeLessThanOrEqual(
        (side[i - 1] as { light: number }).light,
      );
    }
    for (const p of top) expect(p.light).toBeLessThan((side.at(-1) as { light: number }).light);
  });

  it('色は順に割り当て、本体とにじみが同じ色になる（R1）', () => {
    const ambient = build('few', ['#ff0000', '#0000ff'], true);
    ambient.update(0, undefined);
    const [body, halo] = ambient.object.children as unknown as [
      { instanceColor: { array: Float32Array } },
      Drawn,
    ];
    const glow = halo.geometry.getAttribute('color').array;
    for (let i = 0; i < 24; i++) {
      const [r, , b] = body.instanceColor.array.slice(i * 3, i * 3 + 3);
      expect((r as number) > 0).toBe(i % 2 === 0);
      expect((b as number) > 0).toBe(i % 2 === 1);
      expect([glow[i * 4], glow[i * 4 + 1], glow[i * 4 + 2]]).toEqual(
        i % 2 === 0 ? [1, 0, 0] : [0, 0, 1],
      );
    }
  });

  it('にじみは、上下の端で色を変えずに透けて消える（R4。カメラの映像の上で黒ずまないように）', () => {
    const ambient = build('many');
    for (let i = 0; i < 1200; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      const halo = ambient.object.children[1] as unknown as Drawn;
      const glow = halo.geometry.getAttribute('color').array;
      lanterns(ambient).forEach(({ y }, k) => {
        expect(glow[k * 4]).toBe(1);
        const alpha = glow[k * 4 + 3] as number;
        if (y < -1.4 || y > 7.8) expect(alpha).toBeLessThan(0.3);
        if (y > -0.5 && y < 7) expect(alpha).toBeGreaterThan(0.79);
      });
    }
  });

  it('にじみは本体と同じ所にあり、背景に足して明るくする（決定 5）', () => {
    const ambient = build('few');
    ambient.update(0.05, undefined);
    const halo = ambient.object.children[1] as unknown as Drawn & {
      material: { blending: number; depthWrite: boolean };
    };
    const at = halo.geometry.getAttribute('position').array;
    lanterns(ambient).forEach((l, i) => {
      expect(at[i * 3]).toBeCloseTo(l.x, 4);
      expect(at[i * 3 + 2]).toBeCloseTo(l.z, 4);
      expect(Math.abs((at[i * 3 + 1] as number) - l.y)).toBeLessThan(0.3);
    });
    expect(halo.material.blending).toBe(THREE.AdditiveBlending);
    expect(halo.material.depthWrite).toBe(false);
  });

  it('にじみの大きさは画角に合わせて変わり、拡大しても本体の裏に隠れない（R3）', () => {
    const halo = build('few').object.children[1] as unknown as {
      material: { onBeforeCompile: (shader: { vertexShader: string }) => void };
    };
    const shader = { vertexShader: THREE.ShaderLib.points.vertexShader as string };
    halo.material.onBeforeCompile(shader);
    expect(shader.vertexShader).toContain('gl_PointSize = size * projectionMatrix[ 1 ][ 1 ];');
    expect(shader.vertexShader).not.toContain('gl_PointSize = size;');
  });

  it('視差効果を減らす設定では、明るさも変わらない（R5）', () => {
    const ambient = build('few', ['#ffffff'], true);
    const body = ambient.object.children[0] as unknown as {
      instanceColor: { array: Float32Array };
    };
    const halo = ambient.object.children[1] as unknown as Drawn;
    const shown = () => [
      ...body.instanceColor.array,
      ...halo.geometry.getAttribute('position').array,
      ...halo.geometry.getAttribute('color').array,
    ];
    ambient.update(0, undefined);
    const placed = shown();
    for (let i = 0; i < 40; i++) ambient.update(0.05, undefined);
    expect(shown()).toEqual(placed);
  });

  it('見る人の向きを渡すと、画面の上に頭を向ける。位置と動きは変えない（R7・決定 11）', () => {
    const ambient = build('few');
    ambient.update(0.05, undefined);
    const before = lanterns(ambient);
    const up = new THREE.Vector3(0, 0.6, 0.8);
    ambient.update(0, undefined, facing(up));
    const m = positions(ambient.object);
    lanterns(ambient).forEach((l, i) => {
      expect(l.x).toBeCloseTo((before[i] as Lantern).x, 5);
      expect(l.y).toBeCloseTo((before[i] as Lantern).y, 5);
      if (l.size === 0) return;
      const at = (k: number) => (m[i * 16 + k] as number) / l.size;
      expect(at(4) * up.x + at(5) * up.y + at(6) * up.z).toBeGreaterThan(0.98);
    });
  });

  it('上の端から下の端へ出直した直後に進みが 0 秒でも、上の端へ戻らない', () => {
    // すべてを上の端のすぐ下に置く
    vi.spyOn(Math, 'random').mockReturnValue(0.9999);
    const ambient = build('few');
    ambient.update(0.05, undefined);
    ambient.update(0, undefined);
    for (const { y } of lanterns(ambient)) expect(y).toBeCloseTo(-1.6, 5);
  });

  it('視差効果を減らす設定でも、上の向きには合わせ続ける（位置は変えない。決定 11）', () => {
    const ambient = build('few', ['#ffffff'], true);
    ambient.update(0.05, undefined, facing(new THREE.Vector3(0, 1, 0)));
    const before = lanterns(ambient);
    for (let i = 0; i < 20; i++)
      ambient.update(0.05, undefined, facing(new THREE.Vector3(0, 0, 1)));
    const m = positions(ambient.object);
    lanterns(ambient).forEach((l, i) => {
      expect(l.y).toBeCloseTo((before[i] as Lantern).y, 5);
      if (l.size > 0) expect((m[i * 16 + 6] as number) / l.size).toBeGreaterThan(0.98);
    });
  });

  it('体験する人に付いて動き、片付けると形・材質・絵を捨てる', () => {
    const ambient = build('few');
    ambient.update(0.05, new THREE.Vector3(1, 0, -2));
    expect(ambient.object.position.x).toBe(1);
    expect(ambient.object.position.z).toBe(-2);
    const disposed: string[] = [];
    for (const [i, child] of (
      ambient.object.children as unknown as {
        geometry: { addEventListener: (t: string, f: () => void) => void };
        material: { map: unknown; addEventListener: (t: string, f: () => void) => void };
      }[]
    ).entries()) {
      child.geometry.addEventListener('dispose', () => disposed.push(`形${i}`));
      child.material.addEventListener('dispose', () => disposed.push(`材質${i}`));
    }
    const { map } = (ambient.object.children[1] as unknown as { material: { map: never } })
      .material;
    (map as { addEventListener: (t: string, f: () => void) => void }).addEventListener(
      'dispose',
      () => disposed.push('絵'),
    );
    ambient.dispose();
    expect(disposed.sort()).toEqual(['形0', '形1', '材質0', '材質1', '絵'].sort());
  });
});

it.each(['snow', 'hearts', 'stars'])('ほかの種類 %s は、2〜12 m に置いたまま', (type) => {
  // 3.5 m より内側に入る粒は 6 % ほどなので、少なめだと 1 つも無いことがある
  const ambient = create(type, false, 'many');
  for (let i = 0; i < 100; i++) ambient.update(0.05, undefined);
  const at = positions(ambient.object);
  const far = Array.from({ length: at.length / 3 }, (_, i) =>
    Math.hypot(at[i * 3] as number, at[i * 3 + 2] as number),
  );
  // 揺れの分（最大で 0.3 m × √2）だけは越える
  expect(Math.min(...far)).toBeGreaterThan(2 - 0.45);
  expect(Math.min(...far)).toBeLessThan(3.5);
  expect(Math.max(...far)).toBeLessThan(12 + 0.45);
});

describe('蝶（docs/specs/ambient-butterfly.md）', () => {
  type Vec = [number, number, number];
  type Butterfly = { at: Vec; right: Vec; left: Vec; back: Vec; up: Vec };
  const build = (amount: string, colors = ['#ffffff'], reduceMotion = false) => {
    stubCanvas();
    const ambient = createAmbient(THREE, { type: 'butterflies', colors, amount }, { reduceMotion });
    if (!ambient) throw new Error('蝶を作れない');
    return ambient;
  };
  /** 1 匹は続きの 2 つの行列（右の羽・左の羽）。羽の付け根は同じ所にあり、羽の先は行列の 1 列目の向き */
  const butterflies = (ambient: ReturnType<typeof build>): Butterfly[] => {
    const m = positions(ambient.object);
    const column = (wing: number, c: number) =>
      m.slice(wing * 16 + c * 4, wing * 16 + c * 4 + 3) as Vec;
    return Array.from({ length: m.length / 32 }, (_, i) => {
      if (`${column(i * 2, 3)}` !== `${column(i * 2 + 1, 3)}`) throw new Error('羽が離れている');
      const right = column(i * 2, 0);
      const left = column(i * 2 + 1, 0);
      const sum = right.map((v, k) => v + (left[k] as number)) as Vec;
      const size = Math.hypot(...sum);
      return {
        at: column(i * 2, 3),
        right,
        left,
        back: column(i * 2, 2),
        up: sum.map((v) => v / size) as Vec,
      };
    });
  };
  const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** 羽を上げた角度（0 が水平） */
  const open = (b: Butterfly) => Math.asin(dot(b.right, b.up));

  it.each([
    ['few', 40],
    ['normal', 80],
    ['many', 160],
  ])('量 %s では %i 匹（決定 3）', (amount, count) => {
    const ambient = build(amount);
    ambient.update(0, undefined);
    expect(butterflies(ambient)).toHaveLength(count);
  });

  it('色は 1 匹ずつ順に割り当て、左右の羽で同じにする（R1）', () => {
    const ambient = build('few', ['#ff0000', '#0000ff']);
    const { instanceColor } = ambient.object.children[0] as unknown as {
      instanceColor: { array: Float32Array };
    };
    const c = [...instanceColor.array];
    expect(c.slice(0, 12)).toEqual([1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1]);
    expect(c.filter((v, i) => i % 6 === 0 && v === 1)).toHaveLength(20);
  });

  it('いつも 2 m より離れ、目の高さの 1.2 m 下〜6 m 上（上下の揺れの分だけ越える）にいる（R4・決定 4）', () => {
    const ambient = build('many');
    for (let i = 0; i < 2000; i++) {
      ambient.update(0.05, undefined);
      if (i % 40 !== 0) continue;
      for (const { at } of butterflies(ambient)) {
        expect(Math.hypot(at[0], at[2])).toBeGreaterThanOrEqual(2);
        expect(Math.hypot(at[0], at[2])).toBeLessThan(13.4);
        expect(at[1]).toBeGreaterThan(-1.6);
        expect(at[1]).toBeLessThan(6.4);
      }
    }
  });

  // 視点の向き（右・上・手前の軸の、X・Y 回りの角度）。360 度では渡さない
  it.each<[string, [number, number] | null]>([
    ['360 度', null],
    ['画像を正面から', [0, 0]],
    ['机の画像を斜め上から', [-0.9, 0]],
    ['机の画像を真横から', [-0.9, Math.PI / 2]],
    ['机の画像を後ろから', [-0.9, Math.PI]],
    ['上下逆に見る', [Math.PI, 0]],
  ])(
    '%s: 頭を少し上げて進む向きに向け、急に曲がらず、位置が飛ばない（R3・R4・R7）',
    (_name, view) => {
      const seen =
        view === null
          ? undefined
          : new THREE.Quaternion().setFromEuler(new THREE.Euler(view[0], view[1], 0, 'YXZ'));
      const top = new THREE.Vector3(0, 1, 0);
      if (seen) top.applyQuaternion(seen);
      const up = top.toArray() as Vec;
      /** 上の向きに垂直な面へ落とした、長さ 1 の向き */
      const level = (v: Vec): Vec => {
        const flat = v.map((n, k) => n - dot(v, up) * (up[k] as number)) as Vec;
        const size = Math.hypot(...flat);
        return flat.map((n) => n / size) as Vec;
      };
      const ambient = build('many');
      ambient.update(0, undefined, seen);
      let before = butterflies(ambient);
      let headed: Vec[] = [];
      // 1 匹ずつ expect すると遅いので、いちばん外れた値を集めて最後に比べる
      const speeds: number[] = [];
      const worst = { forward: 1, turn: 1, pitch: 0 };
      for (let i = 0; i < 400; i++) {
        ambient.update(0.02, undefined, seen);
        const after = butterflies(ambient);
        headed = after.map((b, k) => {
          const moved = b.at.map((n, c) => n - ((before[k] as Butterfly).at[c] as number)) as Vec;
          speeds.push(Math.hypot(...moved) / 0.02);
          const head = b.back.map((n) => -n) as Vec;
          const ahead = level(head);
          worst.forward = Math.min(worst.forward, dot(ahead, level(moved)));
          worst.turn = Math.min(worst.turn, headed[k] ? dot(headed[k], ahead) : 1);
          worst.pitch = Math.max(worst.pitch, Math.abs(dot(head, up) - Math.sin(0.6)));
          return ahead;
        });
        before = after;
      }
      // 毎秒 0.2〜1.2 m
      expect(speeds.reduce((a, b) => Math.min(a, b))).toBeGreaterThan(0.2);
      expect(speeds.reduce((a, b) => Math.max(a, b))).toBeLessThan(1.2);
      expect(worst.forward).toBeGreaterThan(0.99);
      expect(worst.pitch).toBeLessThan(0.001);
      // 1 秒に 150 度より速く向きを変えない
      expect(worst.turn).toBeGreaterThan(Math.cos((3 * Math.PI) / 180));
    },
  );

  it('見る人の向きが少し変わっただけでは、群れの向きと位置も少ししか変わらない（R7）', () => {
    const ambient = build('few');
    // 画面の上が、群れの真下を向く前後
    const at = (tilt: number) =>
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, tilt));
    ambient.update(1, undefined, at(-0.03));
    const before = butterflies(ambient);
    ambient.update(0, undefined, at(0.03));
    butterflies(ambient).forEach((b, i) => {
      const from = before[i] as Butterfly;
      expect(dot(b.back, from.back)).toBeGreaterThan(Math.cos(0.07));
      expect(Math.hypot(...b.at.map((n, c) => n - (from.at[c] as number)))).toBeLessThan(0.1);
    });
  });

  it('左右の羽を同じだけ上げ下げし、滑るときは小さく動かす（R3・決定 5）', () => {
    const ambient = build('few');
    const seen: number[][] = [];
    for (let i = 0; i < 1000; i++) {
      ambient.update(0.02, undefined);
      const all = butterflies(ambient);
      for (const b of all) expect(dot(b.left, b.up)).toBeCloseTo(dot(b.right, b.up), 5);
      seen.push(all.map(open));
    }
    for (let k = 0; k < 40; k++) {
      const angles = seen.map((s) => s[k] as number);
      expect(Math.min(...angles)).toBeGreaterThan(0.2);
      expect(Math.max(...angles)).toBeLessThan(1.35);
      // 半秒ごとの振れ幅に、大きい所と小さい所がある
      const swings = Array.from({ length: 40 }, (_, w) => {
        const part = angles.slice(w * 25, w * 25 + 25);
        return Math.max(...part) - Math.min(...part);
      });
      expect(Math.max(...swings)).toBeGreaterThan(0.8);
      expect(Math.min(...swings)).toBeLessThan(0.45);
      // 20 秒の羽ばたきの数（開き始めた回数）は 1 秒に 2.5〜3.5 回
      const beats = angles.filter(
        (a, t) =>
          t > 1 &&
          a > (angles[t - 1] as number) &&
          (angles[t - 1] as number) <= (angles[t - 2] as number),
      ).length;
      expect(beats).toBeGreaterThanOrEqual(48);
      expect(beats).toBeLessThanOrEqual(72);
    }
  });

  it('視差効果を減らす設定でも、背中は画面の上の方へ向け続ける（R5・R7）', () => {
    const ambient = build('few', ['#ffffff'], true);
    ambient.update(0.05, undefined);
    const at = butterflies(ambient).map((b) => b.at);
    for (const up of [
      [0, 0.6, 0.8],
      [0, -0.77, 0.64],
      [1, 0, 0],
    ] as Vec[]) {
      const unit = new THREE.Vector3(...up).normalize();
      ambient.update(0.05, undefined, facing(unit));
      const placed = butterflies(ambient);
      // 頭を上げた分（決定 6）だけ傾く
      for (const b of placed) expect(dot(b.up, unit.toArray())).toBeCloseTo(Math.cos(0.6), 3);
      // 向きを合わせるだけで、位置は動かさない
      expect(placed.map((b) => b.at)).toEqual(at);
      ambient.update(0.05, undefined, facing(unit));
      expect(butterflies(ambient)).toEqual(placed);
    }
  });

  it('視差効果を減らす設定では、羽を開いて浮かんだままにする（R5）', () => {
    const ambient = build('few', ['#ffffff'], true);
    ambient.update(0.05, undefined);
    const placed = butterflies(ambient);
    for (const b of placed) {
      expect(open(b)).toBeGreaterThan(0.2);
      expect(open(b)).toBeLessThan(0.8);
    }
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    expect(butterflies(ambient)).toEqual(placed);
  });

  it('体験する人に付いて動き、片付けると形と材質を捨てる', () => {
    const ambient = build('few');
    ambient.update(0.05, new THREE.Vector3(1, 0, -2));
    expect(ambient.object.position.toArray()).toEqual([1, 0, -2]);
    const [mesh] = ambient.object.children as unknown as Record<
      'geometry' | 'material',
      { addEventListener: (type: string, done: () => void) => void }
    >[];
    const disposed: string[] = [];
    mesh?.geometry.addEventListener('dispose', () => disposed.push('形'));
    mesh?.material.addEventListener('dispose', () => disposed.push('材質'));
    ambient.dispose();
    expect(disposed.sort()).toEqual(['形', '材質'].sort());
  });
});

describe('ホタル（docs/specs/ambient-firefly.md）', () => {
  type Firefly = { x: number; y: number; z: number; color: string; light: number };
  const build = (amount = 'many', colors = ['#ffffff'], reduceMotion = false) => {
    stubCanvas();
    const ambient = createAmbient(THREE, { type: 'fireflies', colors, amount }, { reduceMotion });
    if (!ambient) throw new Error('ホタルを作れない');
    return ambient;
  };
  const fireflies = ({ object }: ReturnType<typeof build>): Firefly[] => {
    const { geometry } = object.children[0] as Drawn;
    const pos = geometry.getAttribute('spot').array;
    const col = geometry.getAttribute('color').array;
    return Array.from({ length: pos.length / 3 }, (_, i) => ({
      x: pos[i * 3] as number,
      y: pos[i * 3 + 1] as number,
      z: pos[i * 3 + 2] as number,
      color: [...col.slice(i * 4, i * 4 + 3)].join(),
      light: col[i * 4 + 3] as number,
    }));
  };

  it.each([
    ['few', 120],
    ['normal', 240],
    ['many', 480],
  ])('量 %s では %i 匹（決定 3）', (amount, count) => {
    expect(fireflies(build(amount))).toHaveLength(count);
  });

  it('2 色なら半分ずつで、光が消えていく間も色は変わらない（R1・R3）', () => {
    const ambient = build('few', ['#ff0000', '#0000ff']);
    ambient.update(0, undefined);
    const before = fireflies(ambient);
    const colors = before.map((f) => f.color);
    expect(new Set(colors).size).toBe(2);
    expect(colors.filter((c) => c === colors[0])).toHaveLength(60);
    for (let i = 0; i < 60; i++) ambient.update(0.05, undefined);
    expect(fireflies(ambient).map((f) => f.color)).toEqual(colors);
  });

  it('体験する人の 2 m より近くに来ず、足元から見上げるほどの高さまでの低い所を、どの方角でも漂う（R2・R4）', () => {
    const ambient = build();
    const quarters = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      const all = fireflies(ambient);
      const far = all.map(({ x, z }) => Math.hypot(x, z));
      const heights = all.map(({ y }) => y);
      // 1 匹ごとに expect を呼ぶと数十万回になり、遅い CI で時間切れになる。コマごとの端の値で見る
      expect(Math.min(...far)).toBeGreaterThanOrEqual(2);
      expect(Math.max(...far)).toBeLessThan(10);
      expect(Math.min(...heights)).toBeGreaterThan(-1.6);
      expect(Math.max(...heights)).toBeLessThan(2.5);
      for (const { x, z } of all) quarters.add(`${x > 0},${z > 0}`);
    }
    expect(quarters.size).toBe(4);
  });

  it('ゆっくり漂い、位置も明るさも飛ばない（R3）', () => {
    const ambient = build();
    ambient.update(0, undefined);
    let before = fireflies(ambient);
    for (let i = 0; i < 600; i++) {
      ambient.update(1 / 30, undefined);
      const after = fireflies(ambient);
      const moves = after.map((f, k) => {
        const b = before[k] as Firefly;
        return Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z) * 30;
      });
      const flickers = after.map((f, k) => Math.abs(f.light - (before[k] as Firefly).light) * 30);
      expect(Math.max(...moves)).toBeLessThan(0.6);
      // 1 秒に 1.6 まで（いちばん暗い所から明るい所まで 0.6 秒より長くかける）
      expect(Math.max(...flickers)).toBeLessThan(1.6);
      before = after;
    }
  });

  it('1 匹ずつ違う調子で、消えた後に 3 秒以上の間をおいて光る。いつも 3〜7 割が光っている（R3）', () => {
    const ambient = build();
    const peaks = fireflies(ambient).map(() => [] as number[]);
    const lit = peaks.map(() => true); // 見始めたときに光っている分は数えない
    for (let i = 0; i < 1200; i++) {
      ambient.update(0.05, undefined);
      const all = fireflies(ambient);
      const shining = all.filter((f) => f.light > 0.3).length / all.length;
      expect(shining).toBeGreaterThan(0.3);
      expect(shining).toBeLessThan(0.7);
      all.forEach((f, k) => {
        if (f.light > 0.9 && !lit[k]) {
          lit[k] = true;
          peaks[k]?.push(i * 0.05);
        } else if (f.light < 0.01) lit[k] = false;
      });
    }
    for (const times of peaks) {
      expect(times.length).toBeGreaterThan(8); // 60 秒で、最も遅い 5 秒ごとでも 11 回は光る
      times.slice(1).forEach((t, k) => {
        expect(t - (times[k] as number)).toBeGreaterThan(2.9);
        expect(t - (times[k] as number)).toBeLessThan(5.1);
      });
    }
  });

  it('低い所ほど多く、目の高さより下が半分をはっきり超える（R2）', () => {
    const ambient = build();
    let low = 0;
    let all = 0;
    for (let i = 0; i < 20; i++) {
      // 1 回の並びの偏りに左右されないよう、作り直して数える
      const once = i === 0 ? ambient : build();
      once.update(0, undefined);
      const heights = fireflies(once).map((f) => f.y);
      low += heights.filter((y) => y < 0).length; // 目の高さより下
      all += heights.length;
    }
    expect(low / all).toBeGreaterThan(0.57);
  });

  it('直径 0.5 m の、カメラを向く板で描く。点では、中心が画面の外に出ると丸ごと消える（R4・決定 1・4）', () => {
    const [mesh] = build('few').object.children as unknown as {
      isMesh?: boolean;
      isPoints?: boolean;
      geometry: { instanceCount: number; getAttribute: (name: string) => { array: Float32Array } };
      material: { onBeforeCompile: (shader: { vertexShader: string }) => void };
    }[];
    if (!mesh) throw new Error('ホタルが無い');
    expect([mesh.isMesh, mesh.isPoints, mesh.geometry.instanceCount]).toEqual([
      true,
      undefined,
      120,
    ]);
    const corners = mesh.geometry.getAttribute('position').array;
    expect(Math.max(...corners) - Math.min(...corners)).toBeCloseTo(0.5);
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader as string };
    mesh.material.onBeforeCompile(shader);
    // three.js の部品の名前が変わると、置き換わらずに全部が原点に重なる
    expect(shader.vertexShader).toContain('modelViewMatrix * vec4( spot, 1.0 )');
    expect(shader.vertexShader).not.toContain('#include <project_vertex>');
  });

  it('光を足さず、透かして消す。部品（描く順 0 以下）の後に描き、手前の光を塗りつぶさせない（R3・R4・決定 2）', () => {
    const [mesh] = build('few').object.children as unknown as {
      material: object;
      renderOrder: number;
    }[];
    expect(mesh?.renderOrder).toBe(1);
    expect(mesh?.material).toMatchObject({
      blending: THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
    });
  });

  it('画像トラッキングでは、画像の中心の上にも下にも届く（R7）', () => {
    const { lift, stretch } = placeAroundImage('fireflies');
    const ambient = build();
    ambient.update(0, undefined);
    const heights = fireflies(ambient).map((f) => f.y * 0.08 * stretch + lift);
    expect(Math.max(...heights)).toBeGreaterThan(0.25);
    expect(Math.max(...heights)).toBeLessThan(0.5);
    expect(Math.min(...heights)).toBeLessThan(-0.25);
    expect(Math.min(...heights)).toBeGreaterThan(-0.5);
    expect(placeAroundImage('snow')).toEqual({ lift: -0.2, stretch: 1 });
  });

  it('作り直すときは、形・材質・絵を捨てる', () => {
    const ambient = build('few');
    const [mesh] = ambient.object.children as unknown as {
      geometry: { addEventListener: (type: string, run: () => void) => void };
      material: {
        addEventListener: (type: string, run: () => void) => void;
        map: { addEventListener: (type: string, run: () => void) => void };
      };
    }[];
    if (!mesh) throw new Error('ホタルが無い');
    const disposed: string[] = [];
    mesh.geometry.addEventListener('dispose', () => disposed.push('形'));
    mesh.material.addEventListener('dispose', () => disposed.push('材質'));
    mesh.material.map.addEventListener('dispose', () => disposed.push('絵'));
    ambient.dispose();
    expect(disposed.sort()).toEqual(['形', '材質', '絵'].sort());
  });

  it('視差効果を減らす設定では、位置も明るさも変わらず、どのホタルも光ったまま（R5）', () => {
    const ambient = build('many', ['#ffffff'], true);
    ambient.update(0, undefined);
    const placed = fireflies(ambient);
    for (const { light } of placed) expect(light).toBeGreaterThanOrEqual(0.4);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    expect(fireflies(ambient)).toEqual(placed);
  });

  it('体験する人に付いて動く', () => {
    const ambient = build('few');
    const { position } = ambient.object as unknown as { position: { toArray: () => number[] } };
    ambient.update(0, new THREE.Vector3(1, 2, 3));
    expect(position.toArray()).toEqual([1, 2, 3]);
  });
});

describe('流れ星（docs/specs/ambient-shooting-star.md）', () => {
  type Point = [number, number, number];
  type Star = { head: Point; tail: Point; color: string; light: number };
  const RADIUS = 45;
  const build = (amount = 'many', colors = ['#ffffff'], reduceMotion = false) => {
    stubCanvas();
    const ambient = createAmbient(
      THREE,
      { type: 'shootingStars', colors, amount },
      { reduceMotion },
    );
    if (!ambient) throw new Error('流れ星を作れない');
    return ambient;
  };
  const stars = ({ object }: ReturnType<typeof build>): Star[] => {
    const { geometry } = object.children[0] as Drawn;
    const [head, tail, color] = ['spot', 'tail', 'color'].map(
      (name) => geometry.getAttribute(name).array,
    ) as [Float32Array, Float32Array, Float32Array];
    return Array.from({ length: head.length / 3 }, (_, i) => ({
      head: [...head.slice(i * 3, i * 3 + 3)] as Point,
      tail: [...tail.slice(i * 3, i * 3 + 3)] as Point,
      color: [...color.slice(i * 4, i * 4 + 3)].join(),
      light: color[i * 4 + 3] as number,
    }));
  };
  const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const degrees = (rad: number) => (rad * 180) / Math.PI;
  const elevation = ([x, y, z]: Point) => degrees(Math.atan2(y, Math.hypot(x, z)));

  it.each([
    ['few', 20],
    ['normal', 40],
    ['many', 80],
  ])('量 %s では %i 本ぶんがくり返し流れる（決定 3）', (amount, count) => {
    expect(stars(build(amount))).toHaveLength(count);
  });

  it('2 色なら半分ずつで、流れている間も色は変わらない（R1）', () => {
    const ambient = build('few', ['#ff0000', '#0000ff']);
    ambient.update(0, undefined);
    const colors = stars(ambient).map((s) => s.color);
    expect(new Set(colors).size).toBe(2);
    expect(colors.filter((c) => c === colors[0])).toHaveLength(10);
    for (let i = 0; i < 100; i++) ambient.update(0.05, undefined);
    expect(stars(ambient).map((s) => s.color)).toEqual(colors);
  });

  it('地平線の少し上から見上げる高さまでの空を、物が置かれる所（散らす並べ方で 28 m まで）より遠く、景色の球（50 m）の内側で流れ、真上と地面には出ない（R2・R4）', () => {
    const ambient = build();
    const far = { min: Number.POSITIVE_INFINITY, max: 0 };
    const high = { min: 90, max: -90 };
    for (let i = 0; i < 1000; i++) {
      ambient.update(0.05, undefined);
      for (const { head, tail, light } of stars(ambient)) {
        if (light === 0) continue;
        for (const end of [head, tail]) {
          far.min = Math.min(far.min, apart(end, [0, 0, 0]));
          far.max = Math.max(far.max, apart(end, [0, 0, 0]));
          high.min = Math.min(high.min, elevation(end));
          high.max = Math.max(high.max, elevation(end));
        }
      }
    }
    expect(far.min).toBeGreaterThan(41);
    expect(far.max).toBeLessThanOrEqual(RADIUS + 0.001);
    expect(high.min).toBeGreaterThan(9);
    expect(high.max).toBeLessThan(56);
  });

  it('光っている間は、同じ側へ斜めに落ち続け、飛ばない。尾は通ってきた道に伸びる（R2・R3）', () => {
    const ambient = build();
    ambient.update(0, undefined);
    let before = stars(ambient);
    const sides = new Set<number>();
    const speeds: number[] = [];
    let rising = 0; // 上がった回数と、尾が頭より下に出た回数
    for (let i = 0; i < 600; i++) {
      ambient.update(1 / 60, undefined);
      const after = stars(ambient);
      after.forEach((s, k) => {
        const b = before[k] as Star;
        if (s.light === 0 || b.light === 0) return;
        speeds.push(apart(s.head, b.head) * 60);
        if (s.head[1] >= b.head[1] || s.tail[1] <= s.head[1]) rising++;
        // 見る人から見て、左右のどちらへ動いたか（真上から見た回る向き）
        sides.add(Math.sign(b.head[0] * s.head[2] - b.head[2] * s.head[0]));
      });
      before = after;
    }
    expect(Math.min(...speeds)).toBeGreaterThan(6);
    expect(Math.max(...speeds)).toBeLessThan(45);
    expect(rising).toBe(0);
    expect(sides.size).toBe(1);
  });

  it('1 本は 0.7〜1.3 秒で流れて消え、同じ流れ星は 3 秒以上の間をおく。光は急に現れず、急に消えない（R3・決定 5）', () => {
    const ambient = build();
    ambient.update(0, undefined);
    const step = 1 / 60;
    const shone = stars(ambient).map(() => [] as { from: number; to: number }[]);
    let before = stars(ambient).map((s) => s.light);
    let jump = 0;
    for (let i = 1; i < 3000; i++) {
      ambient.update(step, undefined);
      const lights = stars(ambient).map((s) => s.light);
      lights.forEach((light, k) => {
        jump = Math.max(jump, Math.abs(light - (before[k] as number)));
        const list = shone[k] as { from: number; to: number }[];
        if (light > 0 && before[k] === 0) list.push({ from: i * step, to: Number.NaN });
        const last = list[list.length - 1];
        if (light === 0 && (before[k] as number) > 0 && last) last.to = i * step;
      });
      before = lights;
    }
    expect(jump).toBeLessThan(0.2);
    for (const list of shone) {
      const done = list.filter((s) => !Number.isNaN(s.to));
      expect(done.length).toBeGreaterThan(4); // 50 秒で、最も間のあく 8.2 秒ごとでも 6 本
      done.forEach(({ from, to }, k) => {
        expect(to - from).toBeGreaterThan(0.65);
        expect(to - from).toBeLessThan(1.35);
        const next = list[k + 1];
        if (next) expect(next.from - to).toBeGreaterThan(3 - step * 2); // 前後 1 コマぶんの誤差
      });
    }
  });

  it('どの方角にも流れる（量「ふつう」で、30 秒のうちに 45 度ごとの 8 方向すべて。R2）', () => {
    const ambient = build('normal');
    const seen = new Set<number>();
    for (let i = 0; i < 600; i++) {
      ambient.update(0.05, undefined);
      for (const { head, light } of stars(ambient)) {
        if (light > 0.5)
          seen.add(Math.floor((degrees(Math.atan2(head[2], head[0])) + 180) / 45) % 8);
      }
    }
    expect(seen.size).toBe(8);
  });

  it('視差効果を減らす設定では、どの流れ星も光の筋のまま、位置も明るさも変わらない（R5）', () => {
    const ambient = build('many', ['#ffffff'], true);
    ambient.update(0, undefined);
    const placed = stars(ambient);
    for (const { head, tail, light } of placed) {
      expect(light).toBeGreaterThan(0.5);
      expect(apart(head, tail)).toBeGreaterThan(4);
    }
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    expect(stars(ambient)).toEqual(placed);
  });

  it('頭だけ白い、カメラを向く細い帯で描き、頭から尾の間に張る。光を足さず、いちばん先に描く（決定 1・2）', () => {
    const [mesh] = build('few').object.children as unknown as {
      isMesh?: boolean;
      renderOrder: number;
      geometry: { instanceCount: number };
      material: {
        onBeforeCompile: (shader: { vertexShader: string; fragmentShader: string }) => void;
      };
    }[];
    if (!mesh) throw new Error('流れ星が無い');
    expect([mesh.isMesh, mesh.geometry.instanceCount, mesh.renderOrder]).toEqual([true, 20, -5]);
    expect(mesh.material).toMatchObject({
      blending: THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
    });
    const shader = {
      vertexShader: THREE.ShaderLib.basic.vertexShader as string,
      fragmentShader: THREE.ShaderLib.basic.fragmentShader as string,
    };
    mesh.material.onBeforeCompile(shader);
    // 頭の芯だけを白へ寄せる（R2）
    expect(shader.fragmentShader).toContain('mix( vColor.rgb, vec3( 1.0 ), whiteHead )');
    expect(shader.fragmentShader).not.toContain('#include <color_fragment>');
    expect(shader.vertexShader).toContain('modelViewMatrix * vec4( spot, 1.0 )');
    expect(shader.vertexShader).toContain('modelViewMatrix * vec4( tail, 1.0 )');
    expect(shader.vertexShader).not.toContain('#include <project_vertex>');
    // 編集画面で寄っても、カメラの目の前では見えない（決定 10）
    expect(shader.vertexShader).toContain('vColor.a *= smoothstep( 8.0, 20.0,');
  });

  // 描く順は、花火 -4・光の輪 -1・部品 0（決定 2）
  it.each([
    ['sky', 45, -5],
    ['editor', 24, 1],
    ['image', 45, 1],
  ] as const)('%s では %i m 先を流れ、描く順は %i（決定 2・10）', (place, radius, order) => {
    stubCanvas();
    const ambient = createAmbient(
      THREE,
      { type: 'shootingStars', colors: ['#ffffff'], amount: 'few' },
      { reduceMotion: false, place },
    );
    if (!ambient) throw new Error('流れ星を作れない');
    ambient.update(0, undefined);
    const lengths = stars(ambient)
      .filter((s) => s.light === 0) // 流れ終えた流れ星の頭は、道の終わりにある
      .map((s) => apart(s.head, [0, 0, 0]));
    expect(lengths.length).toBeGreaterThan(0);
    expect(Math.min(...lengths)).toBeCloseTo(radius, 3);
    expect(Math.max(...lengths)).toBeCloseTo(radius, 3);
    const [mesh] = ambient.object.children as unknown as { renderOrder: number }[];
    expect(mesh?.renderOrder).toBe(order);
  });

  it('作り直すときは、形・材質・絵を捨てる', () => {
    const ambient = build('few');
    const [mesh] = ambient.object.children as unknown as {
      geometry: { addEventListener: (type: string, run: () => void) => void };
      material: {
        addEventListener: (type: string, run: () => void) => void;
        map: { addEventListener: (type: string, run: () => void) => void };
      };
    }[];
    if (!mesh) throw new Error('流れ星が無い');
    const disposed: string[] = [];
    mesh.geometry.addEventListener('dispose', () => disposed.push('形'));
    mesh.material.addEventListener('dispose', () => disposed.push('材質'));
    mesh.material.map.addEventListener('dispose', () => disposed.push('絵'));
    ambient.dispose();
    expect(disposed.sort()).toEqual(['形', '材質', '絵'].sort());
  });

  it('体験する人に付いて動く', () => {
    const ambient = build('few');
    const { position } = ambient.object as unknown as { position: { toArray: () => number[] } };
    ambient.update(0, new THREE.Vector3(1, 2, 3));
    expect(position.toArray()).toEqual([1, 2, 3]);
  });
});

describe('バラの花びらと羽（docs/specs/ambient-rose-feather.md）', () => {
  const build = (type: string, amount: string, colors = ['#ffffff']) => {
    stubCanvas();
    const ambient = createAmbient(THREE, { type, colors, amount });
    if (!ambient) throw new Error(`${type} を作れない`);
    return ambient;
  };
  type Sheet = { x: number; y: number; z: number; turn: { angleTo: (q: unknown) => number } };
  const sheets = (ambient: ReturnType<typeof build>): Sheet[] => {
    const m = positions(ambient.object);
    return Array.from({ length: m.length / 16 }, (_, i) => {
      const matrix = new THREE.Matrix4().fromArray(m, i * 16);
      const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(matrix);
      return { x, y, z, turn: new THREE.Quaternion().setFromRotationMatrix(matrix) };
    });
  };
  /** 形の頂点ごとの位置と明るさ */
  const vertices = (type: string) => {
    const { geometry } = build(type, 'few').object.children[0] as Drawn;
    const at = geometry.getAttribute('position').array;
    const tint = geometry.getAttribute('color').array;
    return Array.from({ length: at.length / 3 }, (_, i) => ({
      x: at[i * 3] as number,
      y: at[i * 3 + 1] as number,
      z: at[i * 3 + 2] as number,
      light: tint[i * 3] as number,
    }));
  };
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);

  it.each([
    ['rosePetals', 'few', 90],
    ['rosePetals', 'normal', 180],
    ['rosePetals', 'many', 360],
    ['feathers', 'few', 70],
    ['feathers', 'normal', 140],
    ['feathers', 'many', 280],
  ])('%s の量 %s は %i 枚（決定 3）', (type, amount, count) => {
    expect(sheets(build(type, amount))).toHaveLength(count);
  });

  it.each(['rosePetals', 'feathers'])('%s は、選んだ色を 1 枚ずつ順に割り当てる（R1）', (type) => {
    const mesh = build(type, 'few', ['#ff0000', '#0000ff']).object.children[0] as unknown as {
      instanceColor: { array: Float32Array };
      material: { vertexColors: boolean };
    };
    expect([...mesh.instanceColor.array.slice(0, 6)]).toEqual([1, 0, 0, 0, 0, 1]);
    expect(mesh.material.vertexColors).toBe(true);
  });

  it('バラの花びらは長さ 0.28 m で幅が広く、反っていて、付け根が先より暗い（R2・決定 3）', () => {
    const petal = vertices('rosePetals');
    expect(span(petal.map((v) => v.y))).toBeCloseTo(0.28, 2);
    expect(span(petal.map((v) => v.x))).toBeGreaterThan(0.24);
    expect(span(petal.map((v) => v.z))).toBeGreaterThan(0.04);
    const low = Math.min(...petal.map((v) => v.y));
    const lights = (part: typeof petal) => part.map((v) => v.light);
    const base = lights(petal.filter((v) => v.y < low + 0.03));
    const tip = lights(petal.filter((v) => v.y > low + 0.2));
    expect(Math.max(...base)).toBeLessThan(Math.min(...tip));
  });

  it('羽は長さ 0.46 m で細長く、先が反っていて、軸が毛より暗い（R3・決定 3・8）', () => {
    const feather = vertices('feathers');
    expect(span(feather.map((v) => v.y))).toBeCloseTo(0.46, 2);
    const width = span(feather.map((v) => v.x));
    expect(width).toBeGreaterThan(0.08);
    expect(width).toBeLessThan(0.16);
    expect(span(feather.map((v) => v.z))).toBeGreaterThan(0.04);
    const shaft = feather.filter((v) => Math.abs(v.x) < 0.006).map((v) => v.light);
    const vane = feather.filter((v) => Math.abs(v.x) > 0.02).map((v) => v.light);
    expect(Math.min(...shaft)).toBeLessThan(Math.min(...vane));
  });

  it('羽は、縁が毛より暗く、毛の束が 1 つおきに暗い（白い背景でも形が分かる。決定 8）', () => {
    const feather = vertices('feathers');
    const barbs = feather.filter((v) => Math.abs(v.x) > 0.02 && v.light > 0.85);
    expect(barbs.length).toBeGreaterThan(40);
    const open = barbs.filter(
      (b) =>
        !feather.some(
          (v) =>
            v.light < 0.8 &&
            v.x * b.x > 0 &&
            Math.abs(v.x) > Math.abs(b.x) &&
            Math.hypot(v.x - b.x, v.y - b.y) < 0.025,
        ),
    );
    expect(open).toEqual([]);
    expect(span(barbs.map((v) => v.light))).toBeGreaterThan(0.05);
  });

  it('羽は、どの方角から見ても、揺れた側が上がるように 35 度まで傾く（R3・R4・決定 6）', () => {
    const ambient = build('feathers', 'few');
    const steps = Array.from({ length: 440 }, () => {
      ambient.update(0.05, undefined);
      return sheets(ambient);
    });
    const first = steps[0] as Sheet[];
    let checked = 0;
    let worst = 0;
    first.forEach((_, k) => {
      const path = steps.map((step) => step[k] as Sheet);
      // 途中で上から出直した羽は除く
      if (path.some((s, i) => i > 0 && s.y > (path[i - 1] as Sheet).y)) return;
      checked += 1;
      const xs = path.map((s) => s.x);
      const zs = path.map((s) => s.z);
      expect(span(xs)).toBeCloseTo(1.6, 1);
      expect(span(zs)).toBeCloseTo(1.6, 1);
      const [midX, midZ] = [Math.max(...xs) - span(xs) / 2, Math.max(...zs) - span(zs) / 2];
      // 揺れの分の傾きを取り除くと、いつも同じ向きに戻る
      const rest = path.map((s) => {
        const [dx, dz] = [(s.x - midX) / 0.8, (s.z - midZ) / 0.8];
        const lean = Math.hypot(dx, dz);
        const axis = new THREE.Vector3(-dz / lean, 0, dx / lean);
        const angle = -THREE.MathUtils.degToRad(35) * lean;
        return new THREE.Quaternion()
          .setFromAxisAngle(axis, angle)
          .multiply(s.turn as InstanceType<typeof THREE.Quaternion>);
      });
      for (const q of rest) worst = Math.max(worst, q.angleTo(rest[0] as (typeof rest)[number]));
    });
    expect(checked).toBeGreaterThan(5);
    expect(worst).toBeLessThan(THREE.MathUtils.degToRad(2));
  });

  it.each(['rosePetals', 'feathers'])('%s は、四方のどこを向いても降っている（R4）', (type) => {
    const ambient = build(type, 'few');
    ambient.update(0, undefined);
    const sides = new Set(
      sheets(ambient).map(({ x, z }) => Math.floor(Math.atan2(z, x) / (Math.PI / 2))),
    );
    expect([...sides].filter((side) => side < 2).sort()).toEqual([-1, -2, 0, 1]);
  });

  it.each([
    ['rosePetals', 0.35, 0.6],
    ['feathers', 0.2, 0.35],
  ])('%s は毎秒 %f〜%f m で降る（決定 5）', (type, slow, fast) => {
    const ambient = build(type, 'many');
    ambient.update(0, undefined);
    const before = sheets(ambient);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    // 下の端を越えて上から出直したものは除く
    const fallen = sheets(ambient)
      .map((s, i) => (before[i] as Sheet).y - s.y)
      .filter((d) => d > -5);
    expect(fallen.length).toBeGreaterThan(100);
    expect(Math.min(...fallen)).toBeGreaterThan(slow - 0.001);
    expect(Math.max(...fallen)).toBeLessThan(fast + 0.001);
  });

  it.each(['rosePetals', 'feathers'])(
    '%s は、降り続けても体験する人の周りから無くならない（R4）',
    (type) => {
      const ambient = build(type, 'many');
      let low = 0;
      let high = 0;
      let far = 0;
      let near = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 4000; i++) {
        ambient.update(0.05, undefined);
        if (i % 10 !== 0) continue;
        for (const { x, y, z } of sheets(ambient)) {
          near = Math.min(near, Math.hypot(x, z));
          low = Math.min(low, y);
          high = Math.max(high, y);
          far = Math.max(far, Math.hypot(x, z));
        }
      }
      expect(low).toBeGreaterThanOrEqual(-1.601);
      expect(high).toBeLessThanOrEqual(8.001);
      expect(high).toBeGreaterThan(7);
      expect(far).toBeLessThan(13.5);
      // 目の前に来て、景色や物をふさがない
      expect(near).toBeGreaterThan(2);
      expect(near).toBeLessThan(2.6);
    },
  );

  it('羽は揺れに合わせて傾くだけで、回らない（R3・決定 6）。バラの花びらは回る（R2）', () => {
    const widest = (type: string) => {
      const ambient = build(type, 'few');
      ambient.update(0, undefined);
      const start = sheets(ambient);
      const most = start.map(() => 0);
      let jump = 0;
      let last = start;
      for (let i = 0; i < 400; i++) {
        ambient.update(0.05, undefined);
        const now = sheets(ambient);
        now.forEach((s, k) => {
          most[k] = Math.max(most[k] as number, s.turn.angleTo((start[k] as Sheet).turn));
          jump = Math.max(jump, s.turn.angleTo((last[k] as Sheet).turn));
        });
        last = now;
      }
      return { least: Math.min(...most), most: Math.max(...most), jump };
    };
    const deg = THREE.MathUtils.degToRad;
    const feather = widest('feathers');
    expect(feather.least).toBeGreaterThan(deg(30));
    expect(feather.most).toBeLessThan(deg(100));
    expect(feather.jump).toBeLessThan(deg(4));
    expect(widest('rosePetals').most).toBeGreaterThan(deg(150));
  });

  it('桜・紙吹雪・落ち葉は、いままでどおり頂点の色を使わない', () => {
    for (const type of ['petals', 'confetti', 'leaves']) {
      const mesh = build(type, 'few').object.children[0] as unknown as {
        material: { vertexColors: boolean };
      };
      expect(mesh.material.vertexColors).toBe(false);
    }
  });
});

describe('風船（docs/specs/ambient-balloon.md）', () => {
  type Balloon = { x: number; y: number; z: number; size: number; up: number };
  const build = (amount: string, colors = ['#ffffff'], reduceMotion = false) => {
    stubCanvas();
    const ambient = createAmbient(THREE, { type: 'balloons', colors, amount }, { reduceMotion });
    if (!ambient) throw new Error('風船を作れない');
    return ambient;
  };
  /** 位置・大きさ・上向きか（行列の 2 列目が頭の向き） */
  const balloons = (ambient: ReturnType<typeof build>, up = new THREE.Vector3(0, 1, 0)) => {
    const m = positions(ambient.object);
    return Array.from({ length: m.length / 16 }, (_, i): Balloon => {
      const head = new THREE.Vector3().fromArray(m, i * 16 + 4);
      const [x, y, z] = m.slice(i * 16 + 12, i * 16 + 15) as [number, number, number];
      const size = head.length();
      return { x, y, z, size, up: size === 0 ? 1 : head.dot(up) / size };
    });
  };
  type Mesh = Drawn & {
    instanceColor: { array: Float32Array };
    material: {
      onBeforeCompile: (shader: { fragmentShader: string }) => void;
      addEventListener: (t: string, f: () => void) => void;
    };
  };
  const meshOf = (ambient: ReturnType<typeof build>) =>
    ambient.object.children[0] as unknown as Mesh;

  it.each([
    ['few', 40],
    ['normal', 90],
    ['many', 160],
  ])('量 %s では %i 個（決定 3）', (amount, count) => {
    expect(balloons(build(amount))).toHaveLength(count);
  });

  it('選んだ色を 1 個ずつ順に割り当てる（R1）', () => {
    const { array } = meshOf(build('few', ['#ff0000', '#0000ff'])).instanceColor;
    expect([...array.slice(0, 9)]).toEqual([1, 0, 0, 0, 0, 1, 1, 0, 0]);
  });

  it('四方のどこを向いても見える（R2）', () => {
    const ambient = build('few');
    ambient.update(0, undefined);
    const sides = new Set(balloons(ambient).map(({ x, z }) => `${x > 0} ${z > 0}`));
    expect(sides.size).toBe(4);
  });

  it('昇り続けても、体験する人の 3 m より近くに来ず、周りから無くならず、いつもひもが下を向く（R2・決定 5）', () => {
    const ambient = build('many');
    let near = Number.POSITIVE_INFINITY;
    let far = 0;
    let low = 0;
    let high = 0;
    let up = 1;
    for (let i = 0; i < 4000; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      for (const b of balloons(ambient)) {
        near = Math.min(near, Math.hypot(b.x, b.z));
        far = Math.max(far, Math.hypot(b.x, b.z));
        low = Math.min(low, b.y);
        high = Math.max(high, b.y);
        up = Math.min(up, b.up);
      }
    }
    expect(near).toBeGreaterThan(3);
    expect(near).toBeLessThan(3.5);
    expect(far).toBeLessThan(12.5);
    expect(low).toBeGreaterThanOrEqual(-1.601);
    expect(high).toBeLessThanOrEqual(8.001);
    expect(high).toBeGreaterThan(7);
    expect(up).toBeGreaterThan(0.98);
  });

  it('毎秒 0.3〜0.6 m で昇る（決定 4）', () => {
    const ambient = build('many');
    ambient.update(0, undefined);
    const before = balloons(ambient);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined);
    // 上の端を越えて下から出直したものは除く
    const climbed = balloons(ambient)
      .map((b, i) => b.y - (before[i] as Balloon).y)
      .filter((d) => d > -5);
    expect(climbed.length).toBeGreaterThan(100);
    expect(Math.min(...climbed)).toBeGreaterThan(0.299);
    expect(Math.max(...climbed)).toBeLessThan(0.601);
  });

  it('東西にも南北にも 0.3 m ずつ揺れる（決定 4）', () => {
    const ambient = build('few');
    const paths = balloons(ambient).map((): Balloon[] => []);
    for (let i = 0; i < 300; i++) {
      ambient.update(0.05, undefined);
      balloons(ambient).forEach((b, k) => {
        paths[k]?.push(b);
      });
    }
    const span = (values: number[]) => Math.max(...values) - Math.min(...values);
    // 途中で下から出直したものは除く
    const whole = paths.filter((path) =>
      path.every((b, i) => i === 0 || b.y > (path[i - 1] as Balloon).y),
    );
    expect(whole.length).toBeGreaterThan(3);
    for (const path of whole) {
      expect(span(path.map((b) => b.x))).toBeCloseTo(0.6, 1);
      expect(span(path.map((b) => b.z))).toBeCloseTo(0.6, 1);
    }
  });

  it('1 コマごとの大きさの差が小さく、上の端で消えてから下の端に出直す（R4）', () => {
    const ambient = build('many');
    ambient.update(0, undefined);
    let last = balloons(ambient);
    let jump = 0;
    for (let i = 0; i < 1200; i++) {
      ambient.update(0.05, undefined);
      const now = balloons(ambient);
      now.forEach((b, k) => {
        jump = Math.max(jump, Math.abs(b.size - (last[k] as Balloon).size));
      });
      last = now;
    }
    // 毎秒 0.6 m で 0.8 m の間に大きさが変わる
    expect(jump).toBeLessThan(0.04);
  });

  it('下の端と上の端では小さく、間では元の大きさ（R4）', () => {
    const ambient = build('many');
    let edge = 0;
    let least = 1;
    for (let i = 0; i < 1200; i++) {
      ambient.update(0.05, undefined);
      if (i % 20 !== 0) continue;
      for (const { y, size } of balloons(ambient)) {
        if (y < -1.4 || y > 7.8) edge = Math.max(edge, size);
        if (y > -0.5 && y < 7) least = Math.min(least, size);
      }
    }
    expect(edge).toBeGreaterThan(0.1);
    expect(edge).toBeLessThan(0.3);
    expect(least).toBeCloseTo(1, 5);
  });

  it('高さ 1.1 m・幅 0.44 m で、丸い風船の下に細いひもが波打って付く（R2・決定 3）', () => {
    const at = meshOf(build('few')).geometry.getAttribute('position').array;
    const points = Array.from({ length: at.length / 3 }, (_, i) => ({
      x: at[i * 3] as number,
      y: at[i * 3 + 1] as number,
      z: at[i * 3 + 2] as number,
    }));
    const ys = points.map((p) => p.y);
    const xs = points.map((p) => p.x);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1.1, 2);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.44, 2);
    const string = points.filter((p) => p.y < -0.3);
    const wide = Math.max(...string.map((p) => Math.hypot(p.x, p.z)));
    expect(wide).toBeGreaterThan(0.03);
    expect(wide).toBeLessThan(0.06);
    const [left, right] = [
      Math.min(...string.map((p) => p.x)),
      Math.max(...string.map((p) => p.x)),
    ];
    expect(left).toBeLessThan(-0.02);
    expect(right).toBeGreaterThan(0.02);
  });

  it('濃淡と照りは、見る人から見た面の向きで付ける（R3・決定 2）。ひもには照りを付けない', () => {
    const { geometry, material } = meshOf(build('few'));
    const source = THREE.ShaderLib.matcap.fragmentShader as string;
    const shader = { fragmentShader: source };
    material.onBeforeCompile(shader);
    expect(shader.fragmentShader).not.toContain('diffuseColor.rgb * matcapColor.rgb');
    // 明るい所（左上）と、全周の縁の陰と、照り（左上）
    for (const line of [
      'float lit = 1.0 - 0.42 * smoothstep( 0.35, 1.45, distance( facingUv, vec2( - 0.3, 0.4 ) ) );',
      'lit *= 1.0 - 0.16 * smoothstep( 0.78, 0.98, length( facingUv ) );',
      'distance( facingUv * vec2( 1.25, 1.0 ), vec2( - 0.5, 0.5 ) )',
      'vec3 outgoingLight = mix( diffuseColor.rgb * lit, vec3( 1.0 ), shine );',
    ]) {
      expect(shader.fragmentShader).toContain(line);
    }
    const at = geometry.getAttribute('position').array;
    const normal = geometry.getAttribute('normal').array;
    const string = [...at.keys()].filter((k) => k % 3 === 1 && (at[k] as number) < -0.3);
    expect(string.length).toBeGreaterThan(50);
    expect(new Set(string.map((k) => normal[k]))).toEqual(new Set([-1]));
  });

  it('見る人の向きを渡すと、動かさない設定でも画面の上に頭を向ける。位置は変えない（R5・R7）', () => {
    const ambient = build('few', ['#ffffff'], true);
    ambient.update(0.05, undefined);
    const before = balloons(ambient);
    const up = new THREE.Vector3(0, 0.6, 0.8);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined, facing(up));
    const after = balloons(ambient, up);
    expect(Math.min(...after.map((b) => b.up))).toBeGreaterThan(0.98);
    expect(after.map(({ x, y, z }) => [x, y, z])).toEqual(before.map(({ x, y, z }) => [x, y, z]));
  });

  it('体験する人に付いて動き、片付けると形と材質を捨てる', () => {
    const ambient = build('few');
    ambient.update(0.05, new THREE.Vector3(1, 0, -2));
    expect(ambient.object.position.x).toBe(1);
    expect(ambient.object.position.z).toBe(-2);
    const disposed: string[] = [];
    const { geometry, material } = meshOf(ambient) as unknown as {
      geometry: Mesh['material'];
      material: Mesh['material'];
    };
    geometry.addEventListener('dispose', () => disposed.push('形'));
    material.addEventListener('dispose', () => disposed.push('材質'));
    ambient.dispose();
    expect(disposed.sort()).toEqual(['形', '材質'].sort());
  });
});

describe('画像トラッキングでの置き方（image-tracking-ar.md の R9）', () => {
  it.each(AMBIENT_TYPES)(
    '%s は、かざす画像の中心の上にも下にも届き、画像から離れすぎない',
    (type) => {
      stubCanvas();
      const ambient = createAmbient(THREE, { type, colors: ['#ffffff'], amount: 'many' });
      if (!ambient) throw new Error(`${type} を作れない`);
      ambient.update(0, undefined);
      const { lift, stretch, spread = 1 } = placeAroundImage(type);
      const [mesh] = ambient.object.children as unknown as Drawn[];
      if (!mesh) throw new Error('粒が無い');
      const all = positions(ambient.object);
      const size = mesh.instanceMatrix ? 16 : 3;
      const from = mesh.instanceMatrix ? 12 : 0;
      const spots = Array.from({ length: all.length / size }, (_, i) =>
        all.slice(i * size + from, i * size + from + 3),
      ) as [number, number, number][];
      const heights = spots.map(([, y]) => y * 0.08 * stretch + lift);
      expect(Math.max(...heights)).toBeGreaterThan(0.2);
      expect(Math.max(...heights)).toBeLessThan(0.6);
      expect(Math.min(...heights)).toBeLessThan(-0.15);
      const far = spots.map(([x, , z]) => Math.hypot(x, z) * 0.08 * spread);
      expect(Math.max(...far)).toBeLessThan(1.1);
    },
  );
});
