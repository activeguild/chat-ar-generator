import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSparkPoints } from '../../../runtime/spark-points.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

// jsdom の canvas は描けないので、粒の絵を描く呼び出しは受け流す
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
  } as never);
});

const RED = new THREE.Color(0xd7263d);
const make = (hot = true) => createSparkPoints(THREE, 3, 0.05, { order: -4, hot });
const attribute = (sparks: ReturnType<typeof make>, name: string, i: number) => {
  const { array, itemSize } = sparks.object.geometry.attributes[name];
  return Array.from(array.slice(i * itemSize, (i + 1) * itemSize) as Float32Array);
};
/** 粒の中心を、背景（0〜1）の上に重ねた色。three.js の普通の重ね方（色 × 濃さ + 背景 × (1 − 濃さ)）で計算する */
const over = (sparks: ReturnType<typeof make>, i: number, background: number) => {
  const [r, g, b, alpha] = attribute(sparks, 'color', i) as [number, number, number, number];
  return [r, g, b].map((c) => c * alpha + background * (1 - alpha));
};

describe('createSparkPoints（花火・火花の粒。firework-on-bright.md）', () => {
  it('使っていない粒は遠くに置き、見えない', () => {
    const sparks = make();
    expect(attribute(sparks, 'position', 2)).toEqual([0, -1000, 0]);
    expect(attribute(sparks, 'color', 2)[3]).toBe(0);
  });

  // 花火の 7 色（ar360.js と image-tracking.js の FW_COLORS）
  it.each([0xf2a541, 0x2ec4b6, 0xe85d75, 0xf4d35e, 0xc77dff, 0x7ae0ff, 0xff8c42])(
    '白い背景の上でも白く飛ばず、花火の色のまま見える（%i）',
    (hex) => {
      const sparks = make();
      const color = new THREE.Color(hex);
      sparks.light(0, { x: 0, y: 0, z: 0 }, color, 0);
      const [r, g, b] = over(sparks, 0, 1) as [number, number, number];
      expect(r).toBeCloseTo(color.r, 5);
      expect(g).toBeCloseTo(color.g, 5);
      expect(b).toBeCloseTo(color.b, 5);
      // 足して明るくする重ね方だと、背景の白を超えるだけで色が消える
      expect(sparks.object.material.blending).toBe(THREE.NormalBlending);
    },
  );

  it('粒の芯だけを白熱させる（three.js の粒のシェーダーに差し込める）', () => {
    const shader = { fragmentShader: THREE.ShaderLib.points.fragmentShader as string };
    make().object.material.onBeforeCompile(shader);
    expect(shader.fragmentShader).toMatch(
      /#include <color_fragment>\s+diffuseColor\.rgb = mix\(diffuseColor\.rgb, vec3\(1\.0\), 0\.6 \* \(1\.0 - smoothstep\(0\.0, 0\.24, length\(gl_PointCoord - 0\.5\)\)\)\);/,
    );
  });

  it('見つけたときの火花は芯を白熱させない（黒い物でも物の色のまま弾ける）', () => {
    const shader = { fragmentShader: THREE.ShaderLib.points.fragmentShader as string };
    make(false).object.material.onBeforeCompile(shader);
    expect(shader.fragmentShader).toBe(THREE.ShaderLib.points.fragmentShader);
  });

  it('明るさの 1.5 倍を濃さにし、1 で止める', () => {
    const sparks = make();
    const alpha = (light: number) => {
      sparks.fade(0, light);
      return attribute(sparks, 'color', 0)[3] as number;
    };
    expect(alpha(1)).toBe(1);
    expect(alpha(0.67)).toBe(1);
    expect(alpha(0.66)).toBeLessThan(1);
    expect(alpha(0.2) ** 2.2).toBeCloseTo(0.3, 5);
  });

  it('消えかけの粒は、暗い背景では暗くなり、白い背景では白へ戻る（黒い点を残さない）', () => {
    const sparks = make();
    sparks.light(0, { x: 0, y: 0, z: 0 }, RED, 0);
    const steps = [0.5, 0.2, 0.05, 0].map((light) => {
      sparks.fade(0, light);
      return { dark: over(sparks, 0, 0)[0] as number, white: over(sparks, 0, 1)[1] as number };
    });
    for (const [i, step] of steps.entries()) {
      const before = steps[i - 1];
      if (!before) continue;
      expect(step.dark).toBeLessThan(before.dark);
      expect(step.white).toBeGreaterThan(before.white);
    }
    expect(steps.at(-1)).toEqual({ dark: 0, white: 1 });
  });

  it('ところどころの粒を白くきらめかせる', () => {
    const sparks = make();
    sparks.light(1, { x: 1, y: 2, z: 3 }, RED, 1);
    expect(attribute(sparks, 'color', 1)).toEqual([1, 1, 1, 1]);
    expect(attribute(sparks, 'position', 1)).toEqual([1, 2, 3]);
  });

  it('寿命が尽きた粒を片付け、描き直しを知らせる', () => {
    const sparks = make();
    sparks.light(0, { x: 1, y: 2, z: 3 }, RED, 0);
    const { position, color } = sparks.object.geometry.attributes;
    const versions = [position.version, color.version];
    sparks.fade(0, 0);
    sparks.park(0);
    sparks.commit();
    expect(attribute(sparks, 'position', 0)).toEqual([0, -1000, 0]);
    expect(attribute(sparks, 'color', 0)[3]).toBe(0);
    expect([position.version, color.version]).toEqual(versions.map((v) => v + 1));
  });

  it('奥行きを書かず、粒の群が画面の外にはみ出しても消えない', () => {
    const { object } = make();
    expect(object.material).toMatchObject({ size: 0.05, transparent: true, depthWrite: false });
    expect(object.frustumCulled).toBe(false);
  });

  it('ほかの透ける物と重なる順は、見る向きで変わらないよう、渡した順に決める', () => {
    expect(make().object.renderOrder).toBe(-4);
  });
});
