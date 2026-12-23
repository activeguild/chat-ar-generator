import { describe, expect, it, vi } from 'vitest';
import { createAmbient } from '../../../runtime/ambient.js';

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

/** 粒の位置（点の演出は頂点、板の演出は 1 枚ごとの行列） */
function positions(object: { children: Drawn[] }): number[] {
  const child = object.children[0] as Drawn;
  return [...(child.instanceMatrix ?? child.geometry.getAttribute('position')).array];
}

const create = (type: string, reduceMotion: boolean, amount = 'few') => {
  stubCanvas();
  const ambient = createAmbient(THREE, { type, colors: ['#ffffff'], amount }, { reduceMotion });
  if (!ambient) throw new Error(`${type} を作れない`);
  return ambient;
};

// rain・snow は点、confetti・lanterns は板・立体で、動かす処理が別
describe.each(['rain', 'snow', 'confetti', 'lanterns'])('周囲の演出 %s', (type) => {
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
    ambient.update(0.05, undefined);
    expect(positions(ambient.object)).not.toEqual(placed);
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

  it('上の向きを渡すと、その向きに頭を向ける。位置と動きは変えない（R7・決定 11）', () => {
    const ambient = build('few');
    ambient.update(0.05, undefined);
    const before = lanterns(ambient);
    const up = new THREE.Vector3(0, 0.6, 0.8);
    ambient.update(0, undefined, up);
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
    ambient.update(0.05, undefined, new THREE.Vector3(0, 1, 0));
    const before = lanterns(ambient);
    for (let i = 0; i < 20; i++) ambient.update(0.05, undefined, new THREE.Vector3(0, 0, 1));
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
