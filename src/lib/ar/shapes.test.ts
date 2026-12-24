import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  addAccents,
  balloonGeometry,
  cakeGeometry,
  carGeometry,
  christmasTreeGeometry,
  darumaGeometry,
  FLAT_SHAPES,
  faceViewer,
  flatGeometry,
  GLOW_EMISSIVE,
  giftGeometry,
  houseGeometry,
  snowmanGeometry,
  spinShape,
  treasureChestGeometry,
  trophyGeometry,
} from '../../../runtime/shapes.js';
import { OBJECT_SHAPES } from '../ar360/config';

type Point = { x: number; y: number };

function pointsOf(shape: string): Point[] {
  const position = flatGeometry(THREE, shape, 1).getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => ({
    x: position.getX(i),
    y: position.getY(i),
  }));
}

const heightOf = (points: Point[]) =>
  Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y));

/** 表の正面からの光線が当たらない所のうち、外側とつながっていない（形を貫く穴の）点の数 */
function throughHoles(shape: string): number {
  const mesh = new THREE.Mesh(flatGeometry(THREE, shape, 1), new THREE.MeshBasicMaterial());
  const ray = new THREE.Raycaster();
  // 光線の間隔（約 0.028）は、栓が無いときの穴の直径（0.06）より細かい
  const n = 40;
  const at = (i: number) => (i / (n - 1) - 0.5) * 1.1;
  const empty = new Set<number>();
  for (let i = 0; i < n * n; i++) {
    const x = at(i % n);
    const y = at(Math.floor(i / n));
    ray.set(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
    if (ray.intersectObject(mesh).length === 0) empty.add(i);
  }
  // 左下の隅（形の外）から、つながっている所を消していく
  const queue = [0];
  empty.delete(0);
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
    const x = i % n;
    const next = [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n];
    for (const j of next) if (empty.delete(j)) queue.push(j);
  }
  return empty.size;
}

describe('flatGeometry（魚と鳥。animal-shapes.md の R2）', () => {
  it('魚と鳥は平たい形（360 度で表を体験する人に向ける形）に入る', () => {
    expect(FLAT_SHAPES).toEqual(expect.arrayContaining(['fish', 'bird']));
  });

  it.each(['fish', 'bird'])('%s の幅と高さの大きい方は、指定した幅になる', (shape) => {
    const size = new THREE.Box3()
      .setFromObject(new THREE.Mesh(flatGeometry(THREE, shape, 0.9)))
      .getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y)).toBeCloseTo(0.9, 5);
    expect(Math.min(size.x, size.y)).toBeGreaterThan(0.45);
  });

  it.each(['fish', 'bird'])('%s は右の端（頭）が左の端（尾）より細い', (shape) => {
    const points = pointsOf(shape);
    const head = heightOf(points.filter((p) => p.x > 0.42));
    const tail = heightOf(points.filter((p) => p.x < -0.42));
    expect(head).toBeLessThan(tail * 0.75);
  });

  it('鳥のいちばん高い所（翼の先）は、頭より左にある', () => {
    const points = pointsOf('bird');
    const top = points.reduce((a, b) => (b.y > a.y ? b : a));
    expect(top.x).toBeLessThan(0);
  });

  it.each(['fish', 'bird'])('%s は目の所も押せる（裏まで抜けた穴が無い）', (shape) => {
    expect(throughHoles(shape)).toBe(0);
  });
});

describe('addAccents の目（animal-shapes.md の R2）', () => {
  const meshOf = (shape: string) =>
    new THREE.Mesh(flatGeometry(THREE, shape, 1), new THREE.MeshBasicMaterial());

  it.each([
    ['#FFFFFF', '1a1a1a'],
    ['#F4D35E', '1a1a1a'],
    ['#7AE0FF', '1a1a1a'],
    ['#000000', 'ffffff'],
    ['#1B2A6B', 'ffffff'],
  ])('体の色が %s のとき、目の色は #%s', (color, eyeColor) => {
    expect(addAccents(THREE, meshOf('fish'), color)[0].material.color.getHexString()).toBe(
      eyeColor,
    );
  });

  it.each(['fish', 'bird'])('%s の目は頭（右上）にあり、表と裏の両方から見える', (shape) => {
    const mesh = meshOf(shape);
    const [eye] = addAccents(THREE, mesh, '#FFFFFF');
    expect(mesh.children).toEqual([eye]);
    const body = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
    const box = new THREE.Box3().setFromObject(eye);
    expect(box.min.x).toBeGreaterThan(0.1);
    expect(box.max.x).toBeLessThan(0.4);
    expect(box.max.z).toBeGreaterThan(body.max.z);
    expect(box.min.z).toBeLessThan(body.min.z);
  });

  it.each(['fish', 'bird'])('%s の目の中央を押すと、目ではなく体に当たる', (shape) => {
    const mesh = meshOf(shape);
    const { x, y } = addAccents(THREE, mesh, '#FFFFFF')[0].position;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh)[0]?.object).toBe(mesh);
  });

  it('目もリボンも飾りも無い形には何も足さない', () => {
    for (const mesh of [meshOf('star'), new THREE.Mesh(new THREE.BoxGeometry())]) {
      expect(addAccents(THREE, mesh, '#FFFFFF')).toEqual([]);
      expect(mesh.children).toEqual([]);
    }
  });
});

describe('balloonGeometry（balloon-shape.md の R2〜R4）', () => {
  const boundsOf = (height: number, bottom: number) =>
    new THREE.Box3().setFromBufferAttribute(
      balloonGeometry(THREE, height, bottom).getAttribute('position'),
    );

  /** 高さ y の水平な光線を方角 angle から当てたときの、風船の軸から表の面までの距離（当たらなければ null） */
  function radiusAt(y: number, angle: number): number | null {
    const mesh = new THREE.Mesh(balloonGeometry(THREE, 1.2, -0.7), new THREE.MeshBasicMaterial());
    const from = new THREE.Vector3(Math.sin(angle) * 5, y, Math.cos(angle) * 5);
    const ray = new THREE.Raycaster(from, new THREE.Vector3(-from.x, 0, -from.z).normalize());
    const hit = ray.intersectObject(mesh)[0];
    return hit ? 5 - hit.distance : null;
  }

  it.each([
    ['360 度', 1.2, -0.7],
    ['画像トラッキング', 1, -0.25],
  ])('%s の高さと下の端のとおりに置く', (_, height, bottom) => {
    const box = boundsOf(height, bottom);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
  });

  it('風船の部分は、どの方角から押しても表の面に当たり、同じ太さに見える', () => {
    for (const y of [0.4, 0.2, 0, -0.2]) {
      const front = radiusAt(y, 0);
      expect(front).toBeGreaterThan(0.05);
      for (const angle of [0.7, Math.PI / 2, Math.PI, 4]) {
        expect(radiusAt(y, angle)).toBeCloseTo(front as number, 2);
      }
    }
  });

  it('上のほうがいちばん太く、下へすぼまる', () => {
    const at = (y: number) => radiusAt(y, 0) as number;
    expect(at(0.2)).toBeGreaterThan(at(0));
    expect(at(0)).toBeGreaterThan(at(-0.2));
    expect(at(0.2)).toBeGreaterThan(0.28);
    // いちばん太い所は、風船の部分の高さ（0.8）の真ん中より上
    expect(at(0.2)).toBeGreaterThan(at(0) * 1.02);
  });

  it('風船の部分（結び目を含む）の高さは、全体の半分より大きい', () => {
    // 結び目の下の端より下は、ひもの太さしかない
    expect(radiusAt(-0.31, 0)).toBeGreaterThan(0.04);
    expect(boundsOf(1.2, -0.7).max.y + 0.31).toBeGreaterThan(0.6);
  });

  /** ひもの輪（同じ高さの点）ごとの中心。上から順 */
  function stringCenters() {
    const position = balloonGeometry(THREE, 1.2, -0.7).getAttribute('position');
    const rings = new Map<string, InstanceType<typeof THREE.Box3>>();
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i);
      if (p.y > -0.33) continue;
      const key = p.y.toFixed(4);
      rings.set(key, (rings.get(key) ?? new THREE.Box3()).expandByPoint(p));
    }
    return [...rings.values()]
      .map((box) => box.getCenter(new THREE.Vector3()))
      .sort((a, b) => b.y - a.y);
  }

  it.each(['x', 'z'] as const)(
    'ひもは細く、%s の向きに波打つ（正面からも真横からも波打って見える）',
    (axis) => {
      const values = stringCenters().map((c) => c[axis]);
      expect(Math.max(...values)).toBeGreaterThan(0.03);
      expect(Math.min(...values)).toBeLessThan(-0.03);
      expect(Math.max(...values.map(Math.abs))).toBeLessThan(0.08);
    },
  );

  it('ひもの上の端は、結び目の真ん中から離れない', () => {
    const [top = new THREE.Vector3(1, 0, 1)] = stringCenters();
    expect(Math.hypot(top.x, top.z)).toBeLessThan(0.015);
  });

  it('立体なので、360 度で表を体験する人へ向ける形には入らない', () => {
    expect(FLAT_SHAPES).not.toContain('balloon');
  });
});

/**
 * 体と、色の違う部分（リボン・飾り）の見分けが付かない組み合わせ。体の色を赤・緑・青の端から端まで動かす。
 * 発光は、ふだん 0.15・見つけた後 0.45・見つめている間と選択中 0.6・「光らせる」0.8・その選択中 1。
 * 照明は、陰の側面 0.35・日の当たる側面 0.7・上の面 1.27（runtime/ar360.js の照明から）
 */
function weakAccents(geometry: unknown): string[] {
  const shown = (color: number[], strength: number) => {
    const [r = 0, g = 0, b = 0] = color.map((c) => Math.min(1, c * strength));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  const steps = [0, 51, 102, 128, 147, 160, 179, 204, 230, 255];
  const weak: string[] = [];
  for (const r of steps) {
    for (const g of steps) {
      for (const b of steps) {
        const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
        const accent = addAccents(THREE, mesh, hex)[0].material.color.toArray();
        const body = new THREE.Color(hex).toArray();
        for (const light of [0.35, 0.7, 1.27]) {
          for (const emissive of [0.15, 0.45, 0.6, GLOW_EMISSIVE, 1]) {
            const pair = [shown(body, light + emissive), shown(accent, light + emissive)];
            if (Math.max(...pair) / Math.min(...pair) < 1.45) weak.push(`${hex} ${emissive}`);
          }
        }
      }
    }
  }
  return weak;
}

/** 裏返しの（向きが法線と逆の）三角の数 */
function flippedFaces(geometry: InstanceType<typeof THREE.BufferGeometry>): number {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.index;
  const at = (a: unknown, i: number) => new THREE.Vector3().fromBufferAttribute(a, i);
  let flipped = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => index.getX(i + k));
    const origin = at(position, a);
    const face = at(position, b).sub(origin).cross(at(position, c).sub(origin));
    // 円すいの先などの、つぶれた三角は向きが無い
    if (face.length() > 1e-8 && face.dot(at(normal, a)) < 0) flipped++;
  }
  return flipped;
}

describe('giftGeometry と addAccents のリボン（gift-shape.md の R2〜R4）', () => {
  /** 高さ 1.0・底 -0.5（360 度）のプレゼント箱 */
  function gift(color = '#1E8E3E') {
    const mesh = new THREE.Mesh(giftGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    const [ribbon] = addAccents(THREE, mesh, color);
    return { mesh, ribbon };
  }

  /** from から to へ向けて最初に当たる面が、箱とリボンのどちらか（当たらなければ null） */
  function firstSurface(from: [number, number, number], to: [number, number, number]) {
    const { mesh, ribbon } = gift();
    // 当たりを箱に読み替える処理を外し、面そのものを見る
    ribbon.raycast = THREE.Mesh.prototype.raycast;
    const origin = new THREE.Vector3(...from);
    const ray = new THREE.Raycaster(origin, new THREE.Vector3(...to).sub(origin).normalize());
    const hit = ray.intersectObject(mesh)[0];
    if (!hit) return null;
    return hit.object === mesh ? 'box' : 'ribbon';
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く（ちょう結びの上の端まで）', (_, height, bottom) => {
    const mesh = new THREE.Mesh(giftGeometry(THREE, height, bottom), new THREE.MeshBasicMaterial());
    addAccents(THREE, mesh, '#1E8E3E');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect((box.max.x - box.min.x) / height).toBeGreaterThan(0.7);
    expect((box.max.x - box.min.x) / height).toBeLessThan(0.9);
    expect(box.max.x + box.min.x).toBeCloseTo(0, 5);
    expect(box.max.z - box.min.z).toBeCloseTo(box.max.x - box.min.x, 5);
  });

  it.each([
    ['前', 0],
    ['右', Math.PI / 2],
    ['後ろ', Math.PI],
    ['左', -Math.PI / 2],
  ])('%s から見ると、真ん中に縦のリボン、その両脇に箱の面が見える', (_, angle) => {
    const at = (side: number, y: number) => {
      const turn = (x: number, z: number): [number, number, number] => [
        x * Math.cos(angle) + z * Math.sin(angle),
        y,
        -x * Math.sin(angle) + z * Math.cos(angle),
      ];
      return firstSurface(turn(side, 5), turn(side, 0));
    };
    for (const y of [-0.4, -0.1, 0.18]) {
      expect(at(0, y)).toBe('ribbon');
      expect(at(0.25, y)).toBe('box');
      expect(at(-0.25, y)).toBe('box');
    }
  });

  it('真上から見ると、十字のリボンと 4 つの隅の箱の面が見える', () => {
    const at = (x: number, z: number) => firstSurface([x, 5, z], [x, 0, z]);
    for (const [x, z] of [
      [0.34, 0],
      [-0.34, 0],
      [0, 0.34],
      [0, -0.34],
    ] as const) {
      expect(at(x, z)).toBe('ribbon');
    }
    for (const x of [0.3, -0.3]) for (const z of [0.3, -0.3]) expect(at(x, z)).toBe('box');
  });

  it('ふたは箱より張り出す', () => {
    const position = gift().mesh.geometry.getAttribute('position');
    const widthAt = (low: number, high: number) => {
      let width = 0;
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i);
        if (y > low && y < high) width = Math.max(width, position.getX(i));
      }
      return width;
    };
    expect(widthAt(0.2, 0.5)).toBeGreaterThan(widthAt(-0.5, -0.4) * 1.05);
  });

  it.each([
    ['#D7263D', 'ffffff'],
    ['#1E8E3E', 'ffffff'],
    ['#000000', 'ffffff'],
    ['#FF6FA8', 'ffffff'],
    ['#FF6347', 'ffffff'],
    ['#FF4FD8', 'ffffff'],
    ['#888888', 'ffffff'],
    ['#ADADAD', 'd7263d'],
    ['#FFFFFF', 'd7263d'],
    ['#F4D35E', 'd7263d'],
  ])('箱の色が %s のとき、リボンの色は #%s', (color, ribbonColor) => {
    expect(gift(color).ribbon.material.color.getHexString()).toBe(ribbonColor);
  });

  it('どの色の箱でも、どの発光・どの面でも、リボンが見分けられる', () => {
    expect(weakAccents(giftGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('リボンの発光は、描くたびに箱の発光（光らせる・見つめている・選択中）にそろう', () => {
    const { mesh, ribbon } = gift();
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      ribbon.onBeforeRender();
      expect(ribbon.material.emissiveIntensity).toBe(emissiveIntensity);
    }
  });

  it.each([
    ['結び目', 0, 0.36],
    ['右の輪', 0.2, 0.46],
    ['左の輪', -0.2, 0.46],
  ])('ちょう結びの%sを押すと、箱を押したことになる', (_, x, y) => {
    const { mesh } = gift();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it('箱の横の何も無い所を押しても、当たらない', () => {
    const { mesh } = gift();
    const ray = new THREE.Raycaster(new THREE.Vector3(0.6, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh)).toEqual([]);
  });

  it('立体なので、360 度で表を体験する人へ向ける形には入らない', () => {
    expect(FLAT_SHAPES).not.toContain('gift');
  });
});

describe('christmasTreeGeometry と addAccents の飾り（christmas-tree-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）のクリスマスツリー */
  function tree(color = '#1E8E3E') {
    const mesh = new THREE.Mesh(
      christmasTreeGeometry(THREE, 1, -0.5),
      new THREE.MeshBasicMaterial(),
    );
    const [trim] = addAccents(THREE, mesh, color);
    return { mesh, trim };
  }

  const boundsOf = (object: unknown) => new THREE.Box3().setFromObject(object, true);

  /** 方角 angle の外から、横 side・高さ y の所へ水平に向けて当たる物 */
  function hitsAt(mesh: unknown, angle: number, side: number, y: number) {
    const from = new THREE.Vector3(side, y, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const to = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    return new THREE.Raycaster(from, to).intersectObject(mesh);
  }

  /** 高さ y で見える幅の半分 */
  function halfWidthAt(mesh: unknown, angle: number, y: number): number {
    let half = 0;
    for (let side = 0; side < 0.6; side += 0.005) {
      if (hitsAt(mesh, angle, side, y).length > 0) half = side;
    }
    return half;
  }

  /** 段の縁の高さ（下から）。枝葉の頂点のうち、軸から離れた所の高さ */
  function rimHeights(mesh: InstanceType<typeof THREE.Mesh>): number[] {
    const position = mesh.geometry.getAttribute('position');
    const heights = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      if (Math.hypot(position.getX(i), position.getZ(i)) > 0.1) {
        heights.add(Number(position.getY(i).toFixed(3)));
      }
    }
    return [...heights].sort((a, b) => a - b);
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く（星の上の端から鉢の底まで）', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      christmasTreeGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    addAccents(THREE, mesh, '#1E8E3E');
    const box = boundsOf(mesh);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    for (const width of [box.max.x - box.min.x, box.max.z - box.min.z]) {
      expect(width / height).toBeGreaterThan(0.65);
      expect(width / height).toBeLessThan(0.9);
    }
  });

  it('上の端は星、下の端は鉢で、どちらも飾りの色の部分', () => {
    const { mesh, trim } = tree();
    const body = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
    const box = boundsOf(trim);
    expect(box.max.y - body.max.y).toBeGreaterThan(0.05);
    expect(body.min.y - box.min.y).toBeGreaterThan(0.1);
  });

  it.each([0, 0.5, 1, Math.PI / 2, 2.5, Math.PI, 4.2])(
    '方角 %s から見ると 3 段の枝葉に見える（段の下の縁が、すぐ下の段の上より張り出す）',
    (angle) => {
      const { mesh } = tree();
      const rims = rimHeights(mesh);
      expect(rims).toHaveLength(3);
      const widths = rims.map((y) => halfWidthAt(mesh, angle, y + 0.01));
      expect(widths[0]).toBeGreaterThan((widths[1] as number) * 1.1);
      expect(widths[1]).toBeGreaterThan((widths[2] as number) * 1.1);
      for (const [i, y] of rims.slice(1).entries()) {
        // 飾り玉のぶら下がる高さより下で比べる
        expect(halfWidthAt(mesh, angle, y - 0.05)).toBeLessThan((widths[i + 1] as number) * 0.95);
      }
    },
  );

  it.each([0, 0.5, 1, Math.PI / 2, 2.5, Math.PI, 4.2])(
    '方角 %s から見ても、星は線にならず横に広がって見える',
    (angle) => {
      const { mesh } = tree();
      expect(halfWidthAt(mesh, angle, 0.42)).toBeGreaterThan(0.06);
    },
  );

  it.each([0, 0.5, 1, Math.PI / 2, 2.5, Math.PI, 4.2])(
    '方角 %s から見て、枝葉の手前に飾り玉が 5 個以上見える',
    (angle) => {
      const { mesh, trim } = tree();
      // 当たりを枝葉に読み替える処理を外し、面そのものを見る
      trim.raycast = THREE.Mesh.prototype.raycast;
      let balls = 0;
      for (const y of rimHeights(mesh)) {
        let before = false;
        // 横の間隔は、飾り玉の直径（0.068）より十分細かい
        for (let side = -0.42; side <= 0.42; side += 0.01) {
          const ball = hitsAt(mesh, angle, side, y)[0]?.object === trim;
          // 飾り玉に入ったときだけ 1 個と数える
          if (ball && !before) balls++;
          before = ball;
        }
      }
      expect(balls).toBeGreaterThanOrEqual(5);
    },
  );

  it.each([
    ['#1E8E3E', 'ffc83d'],
    ['#D7263D', 'ffc83d'],
    ['#1B2A6B', 'ffc83d'],
    ['#000000', 'ffc83d'],
    ['#888888', 'ffc83d'],
    ['#FFFFFF', 'd7263d'],
    ['#F4D35E', 'd7263d'],
  ])('枝葉の色が %s のとき、飾りの色は #%s', (color, trimColor) => {
    expect(tree(color).trim.material.color.getHexString()).toBe(trimColor);
  });

  it('どの色の枝葉でも、どの発光・どの面でも、飾りが見分けられる', () => {
    expect(weakAccents(christmasTreeGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('飾りの発光は、描くたびに枝葉の発光（光らせる・見つめている・選択中）にそろう', () => {
    const { mesh, trim } = tree();
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      trim.onBeforeRender();
      expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
    }
  });

  it.each([
    ['星', 0.45],
    ['枝葉', -0.15],
    ['鉢', -0.45],
  ])('%sを押すと、ツリーを押したことになる', (_, y) => {
    const { mesh } = tree();
    const hits = hitsAt(mesh, 0, 0, y);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it('枝葉の外に出た飾り玉だけに当たる所を押しても、ツリーを押したことになる', () => {
    const { mesh, trim } = tree();
    const leaves = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial());
    const [lowest = 0] = rimHeights(mesh);
    // 枝葉には当たらず飾りにだけ当たる方角を、一周から探す
    const angles = Array.from({ length: 36 }, (_, i) => (i * Math.PI) / 18).filter(
      (angle) =>
        hitsAt(leaves, angle, 0.375, lowest).length === 0 &&
        hitsAt(trim, angle, 0.375, lowest).length > 0,
    );
    expect(angles.length).toBeGreaterThan(0);
    for (const angle of angles) {
      expect(hitsAt(mesh, angle, 0.375, lowest)[0]?.object).toBe(mesh);
    }
  });

  it('ツリーの横の何も無い所を押しても、当たらない', () => {
    const { mesh } = tree();
    expect(hitsAt(mesh, 0, 0.55, 0)).toEqual([]);
    // 上の段の横（下の段の幅の内側）も、何も無い所
    expect(hitsAt(mesh, 0, 0.33, 0.3)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    const { mesh, trim } = tree();
    for (const { geometry } of [mesh, trim]) expect(flippedFaces(geometry)).toBe(0);
  });

  it('立体なので、360 度で表を体験する人へ向ける形には入らない', () => {
    expect(FLAT_SHAPES).not.toContain('christmasTree');
  });
});

describe('darumaGeometry と addAccents の顔・模様（daruma-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）のだるま */
  function daruma(color = '#D7263D') {
    const mesh = new THREE.Mesh(darumaGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    const accents = addAccents(THREE, mesh, color);
    return { mesh, accents };
  }

  const toBack = new THREE.Vector3(0, 0, -1);

  // 形を作るのは重く、同じ色を何十回も調べるので、色ごとに 1 回だけ作る
  const made = new Map<string | undefined, ReturnType<typeof daruma>>();
  function bare(color?: string) {
    const found = made.get(color) ?? daruma(color);
    // 当たりを体に読み替える処理を外し、面そのものを見る
    for (const a of found.accents) a.raycast = THREE.Mesh.prototype.raycast;
    made.set(color, found);
    return found;
  }

  /** 前の面のうち、調べる範囲に掛かる三角形だけの形（光線の判定は全部の三角形を調べて重いため） */
  function patch(geometry: ReturnType<typeof darumaGeometry>, left: number, right: number) {
    const all = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = all.getAttribute('position');
    const kept: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const at = [i, i + 1, i + 2].map((v) => new THREE.Vector3().fromBufferAttribute(p, v));
      const box = new THREE.Box3().setFromPoints(at);
      const outside =
        box.max.x < left || box.min.x > right || box.max.y < -0.2 || box.min.y > -0.05;
      if (!outside && box.max.z > 0) kept.push(...at.flatMap((v) => v.toArray()));
    }
    return new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(kept, 3),
    );
  }

  /** 正面から見て (x, y) に見える面の色（体は 'body'、何も無ければ null） */
  function colorAt(x: number, y: number, color?: string): string | null {
    const { mesh } = bare(color);
    const hit = new THREE.Raycaster(new THREE.Vector3(x, y, 5), toBack).intersectObject(mesh)[0];
    if (!hit) return null;
    return hit.object === mesh ? 'body' : hit.object.material.color.getHexString();
  }

  const INK = '1a1a1a';
  const FACE = 'fff1dc';

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      darumaGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    addAccents(THREE, mesh, '#D7263D');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect((box.max.x - box.min.x) / height).toBeGreaterThan(0.85);
    expect((box.max.x - box.min.x) / height).toBeLessThan(1);
  });

  it('底は平らな円で、面にぴったり着いて座る（1 点で立たない）', () => {
    const { mesh } = daruma();
    const position = mesh.geometry.getAttribute('position');
    let flat = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < -0.4999) flat = Math.max(flat, position.getX(i));
    }
    expect(flat).toBeGreaterThan(0.2);
    // 真下から見ても、底は体の色の面でふさがっている
    const up = new THREE.Raycaster(new THREE.Vector3(0.1, -5, 0.1), new THREE.Vector3(0, 1, 0));
    expect(5 - (up.intersectObject(mesh)[0]?.distance ?? 0)).toBeCloseTo(0.5, 5);
  });

  it.each([-1, 1])('腹の模様は、片側に 3 本ある（%s の側）', (side) => {
    let lines = 0;
    let before = false;
    for (let x = 0.02; x < 0.32; x += 0.005) {
      const line = colorAt(x * side, -0.24) === 'ffc83d';
      if (line && !before) lines++;
      before = line;
    }
    expect(lines).toBe(3);
  });

  it.each([
    ['右のひとみ', 0.125, 0.13, INK],
    ['左のひとみ', -0.125, 0.13, INK],
    ['右の白目', 0.18, 0.13, FACE],
    ['左の白目', -0.18, 0.13, FACE],
    ['右の眉', 0.125, 0.265, INK],
    ['左の眉', -0.125, 0.265, INK],
    ['右のひげ', 0.14, 0.018, INK],
    ['左のひげ', -0.14, 0.018, INK],
    ['右のひげ（下）', 0.075, -0.016, INK],
    ['左のひげ（下）', -0.075, -0.016, INK],
    ['右の鼻', 0.026, 0.066, INK],
    ['左の鼻', -0.026, 0.066, INK],
    ['口', 0, -0.002, INK],
    ['額', 0, 0.28, FACE],
    ['顔の縁取り（上）', 0, 0.34, 'ffc83d'],
    ['顔の縁取り（右）', 0.3, 0.13, 'ffc83d'],
    ['腹の模様（右）', 0.085, -0.24, 'ffc83d'],
    ['腹の模様（左）', -0.085, -0.24, 'ffc83d'],
    ['腹の真ん中', 0, -0.24, 'body'],
    ['頭', 0, 0.42, 'body'],
    ['体の外', 0.5, 0.4, null],
  ])('正面の%sは決めた色に見える', (_, x, y, expected) => {
    expect(colorAt(x, y)).toBe(expected);
  });

  // 線の端に丸いふたが無いと、縁の面が斜めに切れて、大きく寄ったとき端にとげと切れ込みが見える
  it.each([
    ['右の内側', 0.04, 1],
    ['右の真ん中', 0.105, 1],
    ['左の内側', 0.04, -1],
    ['左の真ん中', 0.105, -1],
  ])('大きく寄っても、腹の模様（%s）の上の端は丸く、とげが無い', (_, from, side) => {
    const { mesh, accents } = daruma();
    const edges = [from * side, (from + 0.04) * side];
    const near = (geometry: ReturnType<typeof darumaGeometry>) =>
      new THREE.Mesh(
        patch(geometry, Math.min(...edges) - 0.05, Math.max(...edges) + 0.05),
        new THREE.MeshBasicMaterial(),
      );
    const line = near(accents[0].geometry);
    const body = near(mesh.geometry);
    const eye = new THREE.Vector3(0, 0, 2.1);
    const isLine = (x: number, y: number) => {
      const ray = new THREE.Raycaster(eye, new THREE.Vector3(x, y, 0.44).sub(eye).normalize());
      const hit = ray.intersectObject(line)[0];
      return hit !== undefined && hit.distance < ray.intersectObject(body)[0].distance;
    };
    // 横の位置ごとの、線の上の端の高さ
    const tops: number[] = [];
    for (let i = 0; i < 40; i++) {
      let y = -0.108;
      while (y > -0.135 && !isLine((from + i * 0.001) * side, y)) y -= 0.0005;
      if (y > -0.135) tops.push(y);
    }
    const peak = Math.max(...tops);
    // 丸い端なら、いちばん高い所の近く（0.002 の内）が幅を持つ。とげは 0.003 ほどしか無い
    expect(tops.filter((y) => peak - y <= 0.002).length).toBeGreaterThanOrEqual(8);
  });

  it.each(['#FFFFFF', '#F4D35E', '#000000'])('体の色が %s でも、顔と墨の色は変わらない', (c) => {
    expect(colorAt(0.125, 0.13, c)).toBe(INK);
    expect(colorAt(0, 0.28, c)).toBe(FACE);
  });

  it('後ろは無地', () => {
    const { mesh, accents } = daruma();
    for (const a of accents) a.raycast = THREE.Mesh.prototype.raycast;
    for (const y of [-0.3, 0, 0.13, 0.3]) {
      for (const x of [-0.2, 0, 0.2]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, y, -5), new THREE.Vector3(0, 0, 1));
        expect(ray.intersectObject(mesh)[0]?.object).toBe(mesh);
      }
    }
  });

  it.each([
    ['#D7263D', 'ffc83d'],
    ['#1E8E3E', 'ffc83d'],
    ['#000000', 'ffc83d'],
    ['#888888', 'ffc83d'],
    ['#FFFFFF', 'd7263d'],
    ['#F4D35E', 'd7263d'],
  ])('体の色が %s のとき、縁取りと模様の色は #%s', (color, trimColor) => {
    expect(colorAt(0, 0.34, color)).toBe(trimColor);
    expect(colorAt(0.085, -0.24, color)).toBe(trimColor);
  });

  it('どの色の体でも、どの発光・どの面でも、縁取りと模様が見分けられる', () => {
    expect(weakAccents(darumaGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('顔・墨・模様の発光は、描くたびに体の発光にそろう', () => {
    const { mesh, accents } = daruma();
    expect(accents).toHaveLength(3);
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      for (const a of accents) {
        a.onBeforeRender();
        expect(a.material.emissiveIntensity).toBe(emissiveIntensity);
      }
    }
  });

  it.each([
    ['ひとみ', 0.125, 0.13],
    ['額', 0, 0.28],
    ['模様', 0.085, -0.24],
    ['頭', 0, 0.42],
  ])('%sを押すと、だるまを押したことになる', (_, x, y) => {
    const { mesh } = daruma();
    const hits = new THREE.Raycaster(new THREE.Vector3(x, y, 5), toBack).intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it('だるまの横の何も無い所を押しても、当たらない', () => {
    const { mesh } = daruma();
    const ray = new THREE.Raycaster(new THREE.Vector3(0.55, 0, 5), toBack);
    expect(ray.intersectObject(mesh)).toEqual([]);
  });

  it('輪の線（目・顔の縁取り）の継ぎ目に、すき間が無い', () => {
    const { accents } = daruma();
    for (const { geometry } of accents) {
      const p = geometry.getAttribute('position').array as Float32Array;
      let gaps = 0;
      for (let i = 0; i < p.length; i += 3) {
        for (let j = i + 3; j < p.length; j += 3) {
          const dx = Math.abs((p[i] as number) - (p[j] as number));
          if (dx > 1e-4) continue;
          const dy = Math.abs((p[i + 1] as number) - (p[j + 1] as number));
          const dz = Math.abs((p[i + 2] as number) - (p[j + 2] as number));
          // ほとんど同じ所にあるのに一致しない点は、継ぎ目のずれ
          if (dy < 1e-4 && dz < 1e-4 && dx + dy + dz > 0) gaps++;
        }
      }
      expect(gaps).toBe(0);
    }
  });

  it('面はどれも外を向く（裏返しだと、線が細く欠けて見える）', () => {
    const { mesh, accents } = daruma();
    for (const { geometry } of [mesh, ...accents]) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('cakeGeometry と addAccents の飾り（cake-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）のケーキ */
  function cake(color = '#7A4526') {
    const mesh = new THREE.Mesh(cakeGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    const [icing, berries, flames] = addAccents(THREE, mesh, color);
    return { mesh, icing, berries, flames };
  }

  type Vec = InstanceType<typeof THREE.Vector3>;
  const parts = cake();
  // 当たりを生地に読み替える処理を外し、面そのものを見る
  for (const part of Object.values(parts)) part.raycast = THREE.Mesh.prototype.raycast;

  /**
   * いちばん手前に見えている部分の名前を返す関数を作る。keep に当てはまる三角だけを残す
   * （粒やしずくで三角が多く、すべてと比べるとカバレッジを測るときに時間切れになる。調べる線が通りうる三角は残す）
   */
  function seen(keep: (corners: Vec[]) => boolean) {
    const meshes = Object.entries(parts).map(([name, { geometry }]) => {
      const position = geometry.getAttribute('position');
      const kept = new THREE.BufferGeometry().setAttribute('position', position);
      const index: number[] = [];
      for (let i = 0; i < geometry.index.count; i += 3) {
        const face = [0, 1, 2].map((k) => geometry.index.getX(i + k) as number);
        const corners = face.map((v) => new THREE.Vector3().fromBufferAttribute(position, v));
        if (keep(corners)) index.push(...face);
      }
      const mesh = new THREE.Mesh(kept.setIndex(index), new THREE.MeshBasicMaterial());
      mesh.name = name;
      return mesh;
    });
    return (from: [number, number, number], to: [number, number, number]): string | null => {
      const origin = new THREE.Vector3(...from);
      const direction = new THREE.Vector3(...to).sub(origin).normalize();
      const [hit] = new THREE.Raycaster(origin, direction).intersectObjects(meshes);
      return hit?.object.name ?? null;
    };
  }

  /** 高さ y を水平に見るとき */
  const seenAt = (y: number) =>
    seen((corners) => corners.some((c) => c.y >= y) && corners.some((c) => c.y <= y));

  const AROUND = [0, 0.5, 1, Math.PI / 2, 2.5, Math.PI, 4.2];

  /** 方角 angle の外から、横 side・高さ y の所へ水平に見る線 */
  function sideView(angle: number, side: number, y: number) {
    const turn = (x: number, z: number): [number, number, number] => {
      const p = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      return [p.x, p.y, p.z];
    };
    return [turn(side, 5), turn(side, 0)] as const;
  }

  /** 高さ y を横一列に見たときの、部分ごとの現れる回数と、見える幅の半分 */
  function across(angle: number, y: number) {
    const look = seenAt(y);
    const counts: Record<string, number> = { mesh: 0, icing: 0, berries: 0, flames: 0 };
    let before: string | null = null;
    let half = 0;
    // 横の間隔は、いちばん細いろうそく（直径 0.036）より十分細かい
    for (let side = -0.52; side <= 0.52; side += 0.01) {
      const now = look(...sideView(angle, side, y));
      if (now !== null) half = Math.max(half, Math.abs(side));
      if (now !== null && now !== before) counts[now] = (counts[now] ?? 0) + 1;
      before = now;
    }
    return { ...counts, half } as Record<'mesh' | 'icing' | 'berries' | 'flames' | 'half', number>;
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く（火の先から皿の底まで）', (_, height, bottom) => {
    const mesh = new THREE.Mesh(cakeGeometry(THREE, height, bottom), new THREE.MeshBasicMaterial());
    const [icing, , flames] = addAccents(THREE, mesh, '#7A4526');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect((box.max.x - box.min.x) / height).toBeCloseTo(1, 1);
    expect((box.max.z - box.min.z) / height).toBeCloseTo(1, 1);
    // 上の端は火、下の端は皿
    expect(new THREE.Box3().setFromObject(flames, true).max.y).toBeCloseTo(box.max.y, 5);
    expect(new THREE.Box3().setFromObject(icing, true).min.y).toBeCloseTo(box.min.y, 5);
  });

  it.each(AROUND)('方角 %s から見ても、2 段の生地・クリーム・いちご・火が見える', (angle) => {
    const lower = across(angle, -0.35);
    const upper = across(angle, 0.03);
    expect(lower.half).toBeGreaterThan(upper.half * 1.4);
    expect(lower.mesh).toBeGreaterThan(0);
    expect(upper.mesh).toBeGreaterThan(0);
    // 段の根元に並ぶクリームの粒
    expect(across(angle, -0.445).icing).toBeGreaterThan(0);
    expect(across(angle, -0.445).mesh).toBeGreaterThanOrEqual(3);
    // 縁から垂れるクリームの間に生地が見える
    const drips = across(angle, -0.18);
    expect(drips.icing).toBeGreaterThanOrEqual(3);
    expect(drips.mesh).toBeGreaterThanOrEqual(3);
    expect(across(angle, -0.07).berries).toBeGreaterThanOrEqual(3);
    // 5 本のうち、奥と手前で重ならないもの
    expect(across(angle, 0.41).flames).toBeGreaterThanOrEqual(3);
    expect(across(angle, 0.25).mesh).toBeGreaterThanOrEqual(3);
  });

  it('真上から見ると、いちごの輪が 8 個・火の輪が 5 個で、その間はクリーム', () => {
    const ringCount = (name: string, ring: number) => {
      const steps = 120;
      const look = seen(
        (corners) =>
          corners.some((c) => Math.hypot(c.x, c.z) >= ring) &&
          corners.some((c) => Math.hypot(c.x, c.z) <= ring + 0.03),
      );
      const shown = Array.from({ length: steps }, (_, i) => {
        const a = (i / steps) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * ring, Math.cos(a) * ring];
        return look([x, 5, z], [x, 0, z]);
      });
      expect(new Set(shown)).toEqual(new Set([name, 'icing']));
      return shown.filter((now, i) => now === name && shown.at(i - 1) !== name).length;
    };
    expect(ringCount('berries', 0.375)).toBe(8);
    expect(ringCount('flames', 0.15)).toBe(5);
  });

  it.each([
    ['#7A4526', 'ffffff'],
    ['#D7263D', 'ffffff'],
    ['#1B2A6B', 'ffffff'],
    ['#000000', 'ffffff'],
    ['#F29CB7', '5a2e1a'],
    ['#FFFFFF', '5a2e1a'],
    ['#F4D35E', '5a2e1a'],
  ])('生地の色が %s のとき、クリームの色は #%s で、いちごと火の色は変わらない', (color, hex) => {
    const { icing, berries, flames } = cake(color);
    expect(icing.material.color.getHexString()).toBe(hex);
    expect(berries.material.color.getHexString()).toBe('d7263d');
    expect(flames.material.color.getHexString()).toBe('ffc83d');
  });

  it('どの色の生地でも、どの発光・どの面でも、クリームが見分けられる', () => {
    expect(weakAccents(cakeGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('クリーム・いちご・火の発光は、描くたびに生地の発光にそろう', () => {
    const { mesh, ...trims } = cake();
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      for (const trim of Object.values(trims)) {
        trim.onBeforeRender();
        expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
      }
    }
  });

  it.each([
    ['火', 0.15, 0.41],
    ['ろうそく', 0.15, 0.25],
    ['いちご', 0.375, -0.07],
    ['生地', 0, -0.35],
    ['皿', 0, -0.49],
  ])('%sを押すと、ケーキを押したことになる', (name, ring, y) => {
    const { mesh } = cake();
    // いちごは半分ずらして並ぶので、1 個目は 22.5 度の方角にある
    const angle = name === 'いちご' ? Math.PI / 8 : 0;
    const [from, to] = sideView(angle, 0, y);
    const origin = new THREE.Vector3(...from);
    const hits = new THREE.Raycaster(
      origin,
      new THREE.Vector3(...to).sub(origin).normalize(),
    ).intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
    if (ring > 0) expect(5 - hits[0].distance).toBeGreaterThan(ring);
  });

  it.each([
    [0.55, -0.3],
    [0.4, 0.1],
    [0.25, 0.3],
  ])('ケーキの横や上の段の横の、何も無い所（横 %s・高さ %s）を押しても、当たらない', (side, y) => {
    const [from, to] = sideView(0, side, y);
    const direction = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
    const ray = new THREE.Raycaster(new THREE.Vector3(...from), direction);
    expect(ray.intersectObject(cake().mesh)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    for (const { geometry } of Object.values(cake())) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('treasureChestGeometry と addAccents の金具・中身（treasure-chest-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）の宝箱 */
  function chest(color = '#8A4B22') {
    const mesh = new THREE.Mesh(
      treasureChestGeometry(THREE, 1, -0.5),
      new THREE.MeshBasicMaterial(),
    );
    const [metal, coins, gems] = addAccents(THREE, mesh, color);
    return { mesh, metal, coins, gems };
  }

  type At = [number, number, number];
  const parts = chest();
  // 当たりを箱に読み替える処理を外し、面そのものを見る
  for (const part of Object.values(parts)) part.raycast = THREE.Mesh.prototype.raycast;

  /** from から direction へ見て、いちばん手前に見えている部分の名前（当たらなければ null） */
  function look(from: At, direction: At): string | null {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(...from),
      new THREE.Vector3(...direction).normalize(),
    );
    const names = new Map<unknown, string>(Object.entries(parts).map(([k, v]) => [v, k]));
    const [hit] = ray.intersectObjects(Object.values(parts), false);
    return names.get(hit?.object) ?? null;
  }

  /**
   * direction へ見たときの、部分ごとの見えた点の数。横 across・縦 up に ±0.65 の範囲を 49 × 49 の格子で見る。
   * 光線を全部の三角に当てると、カバレッジを測るときに時間切れになるので、三角ごとに、掛かる格子の点だけを調べる
   */
  function view(direction: At, across: At, up: At) {
    const N = 24;
    const cell = 0.65 / N;
    const nearest = new Map<number, { depth: number; name: string }>();
    const axes = [across, up, direction].map((a) => new THREE.Vector3(...a));
    for (const [name, { geometry }] of Object.entries(parts)) {
      const position = geometry.getAttribute('position');
      const points = Array.from({ length: position.count }, (_, i) => {
        const p = new THREE.Vector3().fromBufferAttribute(position, i);
        const [x = 0, y = 0, depth = 0] = axes.map((axis) => p.dot(axis));
        return { x: x / cell, y: y / cell, depth };
      });
      for (let t = 0; t < geometry.index.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => points[geometry.index.getX(t + k)]) as [
          (typeof points)[number],
          (typeof points)[number],
          (typeof points)[number],
        ];
        const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        // 裏を向いた面は、画面と同じく見えない
        if (area <= 1e-9) continue;
        const range = (v: number[]) => [
          Math.max(-N, Math.ceil(Math.min(...v))),
          Math.min(N, Math.floor(Math.max(...v))),
        ];
        const [left = 0, right = 0] = range([a.x, b.x, c.x]);
        const [low = 0, high = 0] = range([a.y, b.y, c.y]);
        for (let i = left; i <= right; i++) {
          for (let j = low; j <= high; j++) {
            const wb = ((i - a.x) * (c.y - a.y) - (j - a.y) * (c.x - a.x)) / area;
            const wc = ((b.x - a.x) * (j - a.y) - (b.y - a.y) * (i - a.x)) / area;
            if (wb < 0 || wc < 0 || wb + wc > 1) continue;
            const depth = a.depth + wb * (b.depth - a.depth) + wc * (c.depth - a.depth);
            const key = (i + N) * 100 + j + N;
            if (depth < (nearest.get(key)?.depth ?? Infinity)) nearest.set(key, { depth, name });
          }
        }
      }
    }
    const counts = { mesh: 0, metal: 0, coins: 0, gems: 0 } as Record<string, number>;
    for (const { name } of nearest.values()) counts[name] = (counts[name] ?? 0) + 1;
    return counts as Record<'mesh' | 'metal' | 'coins' | 'gems', number>;
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置き、横長で左右の真ん中にある', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      treasureChestGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    addAccents(THREE, mesh, '#8A4B22');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect(box.max.x + box.min.x).toBeCloseTo(0, 5);
    const [width, depth] = [box.max.x - box.min.x, box.max.z - box.min.z];
    expect(width / height).toBeGreaterThan(0.85);
    expect(width / height).toBeLessThan(1.1);
    expect(width / depth).toBeGreaterThan(1.2);
    // 自転の軸が箱の真ん中から大きく外れない
    expect(Math.abs(box.max.z + box.min.z) / depth).toBeLessThan(0.15);
  });

  it('前から見ると、箱・金具・盛られた金貨・宝石・開いたふたの裏が見える', () => {
    const front = view([0, 0, -1], [1, 0, 0], [0, 1, 0]);
    expect(front.mesh).toBeGreaterThan(300);
    expect(front.metal).toBeGreaterThan(100);
    expect(front.coins).toBeGreaterThan(40);
    expect(front.gems).toBeGreaterThan(3);
    // 錠前（箱の前の真ん中）と、ふたの裏（上の真ん中）
    expect(look([0.06, -0.15, 5], [0, 0, -1])).toBe('metal');
    expect(look([0, 0.35, 5], [0, 0, -1])).toBe('mesh');
  });

  it('後ろから見ると、ふたの丸みに沿った 4 本の帯が見える', () => {
    const row = Array.from({ length: 95 }, (_, i) => look([i * 0.01 - 0.47, 0.2, -5], [0, 0, 1]));
    const bands = row.filter((name, i) => name === 'metal' && row[i - 1] !== 'metal');
    expect(bands).toHaveLength(4);
  });

  it.each([-1, 1])('横（%s の側）から見ると、ふたの端に丸い縁取りが見える', (side) => {
    // ふたの丸みの上の端を、外から中へたどる
    const names = Array.from({ length: 12 }, (_, i) =>
      look([side * 5, 0.42 - i * 0.01, -0.22], [-side, 0, 0]),
    );
    expect(names).toContain('metal');
    expect(names.at(-1)).toBe('mesh');
  });

  it('ふたの帯は裏まで通り、帯と板の境目が、内と外で同じ所にある（重ねると、境目が細い線になって漏れる）', () => {
    const across = (z: number) =>
      Array.from({ length: 95 }, (_, i) => look([i * 0.01 - 0.47, 0.2, z * 5], [0, 0, -z])).map(
        (name) => name === 'metal',
      );
    const [inside, outside] = [across(1), across(-1)];
    // 両端の帯の裏は、ふたの側板に隠れる
    const middle = (row: boolean[]) => row.slice(12, -12);
    expect(middle(inside)).toEqual(middle(outside));
    expect(middle(inside).filter((metal, i, row) => metal && !row[i - 1])).toHaveLength(2);
  });

  it('ふたの側板と端の帯の底が、同じ面で重ならない（重なると、回るたびに箱の色の点がちらつく）', () => {
    // ふたの底は、後ろの縁から前へ 50 度に開いた面。その面に沿って、手前から奥まで 0.5mm おきに調べる
    const open = (50 * Math.PI) / 180;
    const normal = new THREE.Vector3(0, -Math.cos(open), Math.sin(open));
    // 形は高さに合わせて拡大・縮小されるので、金具の幅（もとは 0.988）から倍率を求める
    const k = new THREE.Box3().setFromObject(parts.metal).getSize(new THREE.Vector3()).x / 0.988;
    const both: number[] = [];
    for (let along = 0.01; along < 0.6; along += 0.0005) {
      const at = new THREE.Vector3(
        0.44,
        -0.08 + along * Math.sin(open),
        -0.31 + along * Math.cos(open),
      )
        .addScaledVector(normal, 0.05)
        .add(new THREE.Vector3(0, 0.5, 0))
        .multiplyScalar(k)
        .sub(new THREE.Vector3(0, 0.5, 0));
      const ray = new THREE.Raycaster(at, normal.clone().negate());
      // 手前に別の金具（箱の縁）があっても見落とさないよう、当たった面を全部比べる
      const hits = (part: 'mesh' | 'metal'): number[] =>
        ray.intersectObject(parts[part], false).map((hit: { distance: number }) => hit.distance);
      const metal = hits('metal');
      if (hits('mesh').some((a) => metal.some((b) => Math.abs(a - b) < 1e-5))) both.push(along);
    }
    expect(both).toEqual([]);
  });

  it('真上・斜め上から見ても、金貨と箱が見える', () => {
    const above = view([0, -1, 0], [1, 0, 0], [0, 0, -1]);
    expect(above.coins).toBeGreaterThan(150);
    expect(above.mesh).toBeGreaterThan(100);
    const s = Math.SQRT1_2;
    const slanted = view([0, -s, -s], [1, 0, 0], [0, s, -s]);
    expect(slanted.coins).toBeGreaterThan(200);
    expect(slanted.mesh).toBeGreaterThan(200);
  });

  it.each([
    ['右', [-1, 0, 0], [0, 0, -1]],
    ['後ろ', [0, 0, 1], [-1, 0, 0]],
    ['左', [1, 0, 0], [0, 0, 1]],
  ] as [string, At, At][])(
    '%s から見ると、箱とふたが見え、向こうへ抜けて見えない',
    (_, to, across) => {
      const side = view(to, across, [0, 1, 0]);
      expect(side.mesh).toBeGreaterThan(200);
      expect(side.metal).toBeGreaterThan(60);
      // 箱の胴は、どの高さでも真ん中が抜けない
      for (const y of [-0.45, -0.3, -0.15]) {
        expect(look([-to[0] * 5, y, -to[2] * 5], to)).not.toBeNull();
      }
    },
  );

  it.each([
    ['#8A4B22', 'ffc83d'],
    ['#B3262E', 'ffc83d'],
    ['#1F3A6B', 'ffc83d'],
    ['#000000', 'ffc83d'],
    ['#F4D35E', '5a2e1a'],
    ['#FFFFFF', '5a2e1a'],
  ])('箱の色が %s のとき、金具の色は #%s で、金貨と宝石の色は変わらない', (color, hex) => {
    const { metal, coins, gems } = chest(color);
    expect(metal.material.color.getHexString()).toBe(hex);
    expect(coins.material.color.getHexString()).toBe('f5a010');
    expect(gems.material.color.getHexString()).toBe('d7263d');
  });

  it.each([0.15, GLOW_EMISSIVE, 1])(
    '発光が %s のとき、縁の金具と金貨の山の色が違って見える（光らせると陰影の差は消える）',
    (emissive) => {
      const { metal, coins } = chest();
      const shown = [metal, coins].map(({ material }) =>
        new THREE.Color(material.color)
          .multiplyScalar(1.27 + emissive)
          .toArray()
          .map((v: number) => Math.min(1, v)),
      ) as [number[], number[]];
      const gaps = shown[0].map((v, i) => Math.abs(v - (shown[1][i] as number)));
      expect(Math.max(...gaps)).toBeGreaterThan(0.2);
    },
  );

  it('どの色の箱でも、どの発光・どの面でも、金具が見分けられる', () => {
    expect(weakAccents(treasureChestGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it.each([
    ['開いたふた', 'mesh', 0, 0.35],
    ['金貨の山', 'coins', 0.2, -0.02],
    ['宝石', 'gems', 0.24, 0.05],
    ['錠前', 'metal', 0.06, -0.15],
    ['箱', 'mesh', 0.12, -0.35],
  ])('%sを押すと、宝箱を押したことになる', (_, part, x, y) => {
    // 狙った部分がいちばん手前にあること（後ろの箱に当たって通るのを防ぐ）
    expect(look([x, y, 5], [0, 0, -1])).toBe(part);
    const { mesh } = chest();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it.each([
    [0.56, -0.2],
    [0, 0.53],
  ])('宝箱の外の何も無い所（横 %s・高さ %s）を押しても、当たらない', (x, y) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(chest().mesh)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    for (const { geometry } of Object.values(chest())) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('snowmanGeometry と addAccents の部分（snowman-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）の雪だるま。mesh は帽子とマフラー */
  function snowman(color = '#D7263D') {
    const mesh = new THREE.Mesh(snowmanGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    const [stripes, snow, coal, nose, arms] = addAccents(THREE, mesh, color);
    return { mesh, stripes, snow, coal, nose, arms };
  }

  const parts = snowman();
  // 当たりを体に読み替える処理を外し、面そのものを見る
  for (const part of Object.values(parts)) part.raycast = THREE.Mesh.prototype.raycast;
  const names = new Map(Object.entries(parts).map(([name, mesh]) => [mesh, name]));

  /** (x, y) を、前（+Z）か後ろから水平に見たときに、いちばん手前に見える部分の名前 */
  function seen(x: number, y: number, side = 1): string | null {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, y, 5 * side),
      new THREE.Vector3(0, 0, -side),
    );
    const [hit] = ray.intersectObjects(Object.values(parts), false);
    return hit ? (names.get(hit.object) ?? null) : null;
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く（帽子の上から雪玉の底まで）', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      snowmanGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    const [, snow] = addAccents(THREE, mesh, '#D7263D');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect(new THREE.Box3().setFromObject(snow, true).min.y).toBeCloseTo(bottom, 5);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox.max.y).toBeCloseTo(bottom + height, 5);
    // 腕の先まで入れても、縦より横に広がらない（隣の物に重なりにくい）
    expect((box.max.x - box.min.x) / height).toBeGreaterThan(0.8);
    expect((box.max.x - box.min.x) / height).toBeLessThanOrEqual(1);
  });

  it.each([
    ['右目', 0.065, 0.175, 'coal'],
    ['左目', -0.065, 0.175, 'coal'],
    ['鼻', 0, 0.125, 'nose'],
    ['口の真ん中', 0, 0.057, 'coal'],
    ['ほお', 0.12, 0.12, 'snow'],
    ['上のボタン', 0, -0.13, 'coal'],
    ['下のボタン', 0, -0.33, 'coal'],
    ['腹', -0.12, -0.25, 'snow'],
    ['マフラー', -0.08, -0.01, 'mesh'],
    ['垂れた端', 0.1, -0.1, 'mesh'],
    ['垂れた端のしま', 0.1, -0.175, 'stripes'],
    ['つば', 0.17, 0.28, 'mesh'],
    ['帽子の帯', 0, 0.32, 'stripes'],
    ['帽子', 0, 0.43, 'mesh'],
    ['右の腕', 0.36, -0.033, 'arms'],
    ['左の腕', -0.36, -0.033, 'arms'],
    ['腕の下', 0.42, -0.25, null],
    ['帽子の横', 0.22, 0.4, null],
  ])('前から見た%sは、決めた部分に見える', (_, x, y, expected) => {
    expect(seen(x, y)).toBe(expected);
  });

  it.each([
    ['顔の裏', 0.065, 0.175, 'snow'],
    ['背中', 0, -0.25, 'snow'],
    ['マフラー', 0, -0.01, 'mesh'],
    ['帽子の帯', 0, 0.32, 'stripes'],
  ])('後ろから見た%sは、決めた部分に見える（顔とボタンは前だけ）', (_, x, y, expected) => {
    expect(seen(x, y, -1)).toBe(expected);
  });

  it('底は平らな円で、面にぴったり着いて座る（1 点で立たない）', () => {
    const position = parts.snow.geometry.getAttribute('position');
    let flat = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < -0.4999) flat = Math.max(flat, position.getX(i));
    }
    expect(flat).toBeGreaterThan(0.1);
    const up = new THREE.Raycaster(new THREE.Vector3(0.05, -5, 0.05), new THREE.Vector3(0, 1, 0));
    expect(5 - (up.intersectObject(parts.snow)[0]?.distance ?? 0)).toBeCloseTo(0.5, 5);
  });

  it.each([
    ['#D7263D', 'ffffff'],
    ['#1F3A6B', 'ffffff'],
    ['#17723A', 'ffffff'],
    ['#000000', 'ffffff'],
    ['#FFFFFF', '1f2a5a'],
    ['#F4D35E', '1f2a5a'],
    // 中くらいの明るさは、対比の大きい方
    ['#2E6BE5', 'ffffff'],
    ['#1E8E3E', '1f2a5a'],
    ['#FF6FA8', '1f2a5a'],
  ])('帽子の色が %s のとき、帯としまは #%s で、ほかの部分の色は変わらない', (color, hex) => {
    const { stripes, snow, coal, nose, arms } = snowman(color);
    const colors = [stripes, snow, coal, nose, arms].map((m) => m.material.color.getHexString());
    expect(colors).toEqual([hex, 'ffffff', '1a1a1a', 'ff7a1a', '6b4226']);
  });

  it('どの色の帽子でも、どの発光・どの面でも、帯としまが見分けられる', () => {
    expect(weakAccents(snowmanGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('全部の部分の発光は、描くたびに帽子の発光にそろう', () => {
    const { mesh, ...trims } = snowman();
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      for (const trim of Object.values(trims)) {
        trim.onBeforeRender();
        expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
      }
    }
  });

  it.each([
    ['腹', -0.12, -0.25],
    ['目', 0.065, 0.175],
    ['鼻', 0, 0.125],
    ['腕', 0.36, -0.033],
    ['腕の先', 0.47, 0.043],
    ['小枝', 0.485, -0.004],
    ['帯', 0, 0.32],
    ['帽子', 0, 0.43],
  ])('%sを押すと、雪だるまを押したことになる', (_, x, y) => {
    const { mesh } = snowman();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it.each([
    ['腕の下', 0.42, -0.25],
    ['帽子の横', 0.22, 0.4],
  ])('雪だるまの外の何も無い所（%s）を押しても、当たらない', (_, x, y) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(snowman().mesh)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    for (const { geometry } of Object.values(snowman())) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('trophyGeometry と addAccents の台座・星（trophy-shape.md の R2〜R4）', () => {
  /** 高さ 1・底 -0.5（360 度）の優勝カップ。mesh はカップ・取っ手・脚・銘板 */
  function trophy(color = '#E0A526') {
    const mesh = new THREE.Mesh(trophyGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    const [trim] = addAccents(THREE, mesh, color);
    return { mesh, trim };
  }

  const parts = trophy();
  // 当たりを体に読み替える処理を外し、面そのものを見る
  parts.trim.raycast = THREE.Mesh.prototype.raycast;

  /** (x, y) を、前（+Z）か後ろから水平に見たときに、いちばん手前に見える部分 */
  function seen(x: number, y: number, side = 1): 'cup' | 'trim' | null {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, y, 5 * side),
      new THREE.Vector3(0, 0, -side),
    );
    const [hit] = ray.intersectObjects([parts.mesh, parts.trim], false);
    if (!hit) return null;
    return hit.object === parts.trim ? 'trim' : 'cup';
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置く（カップの口から台座の底まで）', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      trophyGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    const [trim] = addAccents(THREE, mesh, '#E0A526');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect(new THREE.Box3().setFromObject(trim, true).min.y).toBeCloseTo(bottom, 5);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox.max.y).toBeCloseTo(bottom + height, 5);
    // 取っ手の先まで入れても、縦より横に広がらない（隣の物に重なりにくい）
    expect((box.max.x - box.min.x) / height).toBeGreaterThan(0.8);
    expect((box.max.x - box.min.x) / height).toBeLessThanOrEqual(1);
  });

  it.each([
    ['星の真ん中', 0, 0.22, 'trim'],
    ['星の上の角', 0, 0.3, 'trim'],
    ['星の右の角', 0.075, 0.24, 'trim'],
    ['星の角の間', 0.08, 0.32, 'cup'],
    ['口の縁', 0, 0.48, 'cup'],
    ['カップの下', 0, 0.02, 'cup'],
    ['右の取っ手', 0.46, 0.33, 'cup'],
    ['左の取っ手', -0.46, 0.33, 'cup'],
    ['取っ手の輪の中', 0.34, 0.27, null],
    ['脚', 0, -0.2, 'cup'],
    ['脚の横', 0.15, -0.15, null],
    ['台座の上の段', 0, -0.35, 'trim'],
    ['銘板', 0, -0.45, 'cup'],
    ['銘板の横', 0.15, -0.45, 'trim'],
  ])('%sは、前から見ても後ろから見ても決めた部分に見える', (_, x, y, expected) => {
    expect(seen(x, y)).toBe(expected);
    expect(seen(x, y, -1)).toBe(expected);
  });

  it('カップの口は開いていて、上から中が見える', () => {
    const down = new THREE.Raycaster(new THREE.Vector3(0.05, 5, 0), new THREE.Vector3(0, -1, 0));
    const [hit] = down.intersectObjects([parts.mesh, parts.trim], false);
    expect(hit?.object).toBe(parts.mesh);
    expect(hit?.point.y).toBeLessThan(0.05);
  });

  it('星は、薄いカップの内側に突き抜けず、外側の面からも浮かない', () => {
    const position = parts.trim.geometry.getAttribute('position');
    let points = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      if (y < 0) continue;
      points++;
      expect(Math.hypot(x, z)).toBeGreaterThan(0.236);
      expect(Math.hypot(x, z)).toBeLessThan(0.256);
    }
    expect(points).toBeGreaterThan(0);
  });

  it('星は表だけの面で、薄いカップの壁のすぐ裏に、内側を向く面を置かない（点になって透けて見える）', () => {
    const { index } = parts.trim.geometry;
    const position = parts.trim.geometry.getAttribute('position');
    let faces = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) =>
        new THREE.Vector3().fromBufferAttribute(position, index.getX(i + k)),
      );
      if (a.y < 0) continue;
      faces++;
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      expect(normal.z * Math.sign(a.z)).toBeGreaterThan(0.8);
    }
    expect(faces).toBeGreaterThan(0);
  });

  it('取っ手の付け根は、カップの内側に出ない', () => {
    // 中心の軸から取っ手の向き（±X）を見ると、内側の面（薄い壁の手前）に当たる
    for (const side of [1, -1]) {
      for (const [y, inside] of [
        [0.36, 0.238],
        [0.385, 0.241],
        [0.41, 0.244],
        [0.077, 0.204],
        [0.095, 0.21],
      ] as const) {
        const ray = new THREE.Raycaster(new THREE.Vector3(0, y, 0), new THREE.Vector3(side, 0, 0));
        const [hit] = ray.intersectObject(parts.mesh, false);
        expect(hit?.distance).toBeGreaterThan(inside - 0.004);
      }
    }
  });

  it.each([
    ['#E0A526', '2b1d16'],
    ['#C4C9D1', '2b1d16'],
    ['#B0703A', '2b1d16'],
    ['#FFFFFF', '2b1d16'],
    ['#1F3A6B', 'fff6e0'],
    ['#000000', 'fff6e0'],
  ])('カップの色が %s のとき、台座と星は #%s になる', (color, hex) => {
    expect(trophy(color).trim.material.color.getHexString()).toBe(hex);
  });

  it('どの色のカップでも、どの発光・どの面でも、台座と星が見分けられる', () => {
    expect(weakAccents(trophyGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('台座と星の発光は、描くたびにカップの発光にそろう', () => {
    const { mesh, trim } = trophy();
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      trim.onBeforeRender();
      expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
    }
  });

  it.each([
    ['星', 0, 0.22],
    ['取っ手', 0.46, 0.33],
    ['台座', 0.15, -0.45],
  ])('%sを押すと、優勝カップを押したことになる', (_, x, y) => {
    const { mesh } = trophy();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it.each([
    ['脚の横', 0.15, -0.15],
    ['取っ手の輪の中', 0.34, 0.27],
  ])('優勝カップの外の何も無い所（%s）を押しても、当たらない', (_, x, y) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(trophy().mesh)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    for (const { geometry } of Object.values(trophy())) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('houseGeometry と addAccents の壁・窓（house-shape.md の R2〜R4）', () => {
  const NAMES = ['wall', 'frame', 'pane'] as const;
  type Part = 'roof' | (typeof NAMES)[number];

  /** 高さ 1・底 -0.5（360 度）の家。mesh は屋根と扉 */
  function house(color = '#C0392B') {
    const mesh = new THREE.Mesh(houseGeometry(THREE, 1, -0.5), new THREE.MeshBasicMaterial());
    return { mesh, trims: addAccents(THREE, mesh, color) };
  }

  const parts = house();
  // 当たりを体に読み替える処理を外し、面そのものを見る
  for (const trim of parts.trims) trim.raycast = THREE.Mesh.prototype.raycast;

  type Side = 'front' | 'back' | 'right' | 'left' | 'top';
  /** 家の外から水平に（top は真上から）見たときに、いちばん手前に見える部分。u は見る人から見て右への位置 */
  function seen(side: Side, u: number, v: number): Part | null {
    const turn = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2, top: 0 }[side];
    const from = side === 'top' ? new THREE.Vector3(u, 5, v) : new THREE.Vector3(u, v, 5);
    const to = side === 'top' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1);
    const up = new THREE.Vector3(0, 1, 0);
    const ray = new THREE.Raycaster(from.applyAxisAngle(up, turn), to.applyAxisAngle(up, turn));
    const [hit] = ray.intersectObjects([parts.mesh, ...parts.trims], false);
    if (!hit) return null;
    return hit.object === parts.mesh ? 'roof' : (NAMES[parts.trims.indexOf(hit.object)] as Part);
  }

  it.each([
    ['360 度', 1, -0.5],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の高さと底のとおりに置き、横は縦より狭く、奥行きは縦の半分ほど', (_, height, bottom) => {
    const mesh = new THREE.Mesh(
      houseGeometry(THREE, height, bottom),
      new THREE.MeshBasicMaterial(),
    );
    const [wall] = addAccents(THREE, mesh, '#C0392B');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    expect(box.max.y).toBeCloseTo(bottom + height, 5);
    expect(new THREE.Box3().setFromObject(wall, true).min.y).toBeCloseTo(bottom, 5);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox.max.y).toBeCloseTo(bottom + height, 5);
    const { x, z } = box.getSize(new THREE.Vector3());
    expect(x / height).toBeGreaterThan(0.7);
    expect(x / height).toBeLessThanOrEqual(1);
    expect(z / height).toBeGreaterThan(0.5);
    expect(z / height).toBeLessThan(0.6);
  });

  it('いちばん大きい 3 倍を 4 m 先に置いても、見上げた棟の先がラベルの文字の下の端より低い', () => {
    const box = new THREE.Box3().setFromObject(parts.mesh, true);
    const ridge = (box.max.y * 3) / (4 - box.max.z * 3);
    // ラベルは中心から 2 m 上。文字の下の端は札の中心から 0.1 m 下（runtime/ar360.js の makeLabel。40 / 96 の高さの字）
    expect(ridge).toBeLessThan((2 - 0.1) / 4);
  });

  it.each([
    ['前の扉', 'front', -0.17, -0.3, 'roof'],
    ['扉の上の枠', 'front', -0.17, -0.189, 'frame'],
    ['扉の取っ手', 'front', -0.1156, -0.36, 'frame'],
    ['扉と窓の間', 'front', 0, -0.35, 'wall'],
    ['前の窓のガラス', 'front', 0.11, -0.15, 'pane'],
    ['前の窓の桟', 'front', 0.16, -0.15, 'frame'],
    ['屋根裏の窓', 'front', 0.03, 0.18, 'pane'],
    ['屋根の前の縁', 'front', 0, 0.46, 'roof'],
    ['煙突', 'front', 0.24, 0.42, 'wall'],
    ['屋根の外', 'front', -0.3, 0.42, null],
    ['後ろの右の窓', 'back', 0.12, -0.15, 'pane'],
    ['後ろの左の窓', 'back', -0.12, -0.15, 'pane'],
    ['後ろの真ん中（扉は無い）', 'back', 0, -0.35, 'wall'],
    ['右の壁の窓', 'right', 0.05, -0.15, 'pane'],
    ['右の壁の窓の桟', 'right', 0, -0.15, 'frame'],
    ['左の壁の窓', 'left', 0.05, -0.15, 'pane'],
    ['左の壁の窓の横', 'left', 0.15, -0.15, 'wall'],
    ['右の屋根', 'right', 0.2, 0.3, 'roof'],
    ['左の屋根', 'left', 0.2, 0.3, 'roof'],
    ['上から見た屋根', 'top', -0.2, 0.2, 'roof'],
    ['上から見た煙突', 'top', 0.2, -0.08, 'wall'],
  ] as const)('%sは、決めた部分に見える', (_, side, u, v, expected) => {
    expect(seen(side, u, v)).toBe(expected);
  });

  it('壁は、屋根の上に突き抜けず、屋根との間にすき間も無い', () => {
    for (let x = -0.44; x <= 0.44; x += 0.04) {
      for (const z of [-0.26, -0.2, 0.1, 0.2, 0.26]) {
        const onChimney = Math.abs(x - 0.2) < 0.08 && Math.abs(z + 0.08) < 0.08;
        if (!onChimney) expect([x, z, seen('top', x, z)]).toEqual([x, z, 'roof']);
      }
    }
    // 軒の下から水平に見ても、壁の上の端から中が見えない
    for (let y = -0.02; y < 0.4; y += 0.02) {
      expect(['roof', 'wall', 'frame', 'pane']).toContain(seen('front', 0.2, Math.min(y, 0.29)));
      expect(seen('right', 0.25, Math.min(y, 0.45))).toBe('roof');
    }
  });

  it.each([
    ['#C0392B', 'fff6e0'],
    ['#1F3A6B', 'fff6e0'],
    ['#2F7D4F', 'fff6e0'],
    ['#000000', 'fff6e0'],
    ['#FFFFFF', '5a3a26'],
    ['#FFD54F', '5a3a26'],
  ])('屋根の色が %s のとき、壁は #%s、窓の枠は白、ガラスは青みの灰色になる', (color, wall) => {
    const { trims } = house(color);
    const colors = trims.map((t: { material: { color: { getHexString(): string } } }) =>
      t.material.color.getHexString(),
    );
    expect(colors).toEqual([wall, 'ffffff', '3d5a73']);
  });

  it('どの色の屋根でも、どの発光・どの面でも、壁と見分けられる', () => {
    expect(weakAccents(houseGeometry(THREE, 1, -0.5))).toEqual([]);
  });

  it('全部の部分の発光は、描くたびに屋根の発光にそろう', () => {
    const { mesh, trims } = house();
    expect(trims).toHaveLength(3);
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      for (const trim of trims) {
        trim.onBeforeRender();
        expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
      }
    }
  });

  it.each([
    ['扉', -0.17, -0.3],
    ['壁', 0, -0.35],
    ['窓', 0.11, -0.15],
    ['煙突', 0.24, 0.42],
  ])('%sを押すと、家を押したことになる', (_, x, y) => {
    const { mesh } = house();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it('屋根の外の何も無い所を押しても、当たらない', () => {
    const ray = new THREE.Raycaster(new THREE.Vector3(-0.3, 0.42, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(house().mesh)).toEqual([]);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    const { mesh, trims } = house();
    for (const { geometry } of [mesh, ...trims]) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('carGeometry と addAccents の窓・タイヤ・ライト（car-shape.md の R2〜R4）', () => {
  const NAMES = ['window', 'tire', 'metal', 'headlight', 'tailLight'] as const;
  type Part = 'body' | (typeof NAMES)[number];

  /** 前後の長さ 1・タイヤの下 0 の車。mesh は車体 */
  function car(color = '#D7263D') {
    const mesh = new THREE.Mesh(carGeometry(THREE, 1, 0), new THREE.MeshBasicMaterial());
    return { mesh, trims: addAccents(THREE, mesh, color) };
  }

  const parts = car();
  // 当たりを体に読み替える処理を外し、面そのものを見る
  for (const trim of parts.trims) trim.raycast = THREE.Mesh.prototype.raycast;

  type Side = 'side' | 'far' | 'front' | 'rear' | 'top';
  /** 車の外から水平に（top は真上から）見たときに、いちばん手前に見える部分。u は見る人から見て右への位置 */
  function seen(from: Side, u: number, v: number): Part | null {
    const turn = { side: 0, front: Math.PI / 2, far: Math.PI, rear: -Math.PI / 2, top: 0 }[from];
    const eye = from === 'top' ? new THREE.Vector3(u, 5, v) : new THREE.Vector3(u, v, 5);
    const to = from === 'top' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1);
    const up = new THREE.Vector3(0, 1, 0);
    const ray = new THREE.Raycaster(eye.applyAxisAngle(up, turn), to.applyAxisAngle(up, turn));
    const [hit] = ray.intersectObjects([parts.mesh, ...parts.trims], false);
    if (!hit) return null;
    return hit.object === parts.mesh ? 'body' : (NAMES[parts.trims.indexOf(hit.object)] as Part);
  }

  it.each([
    ['360 度', 1.1, -0.25],
    ['画像トラッキング', 1, -0.25],
    ['半分の大きさ', 0.5, 0],
  ])('%s の長さとタイヤの下の高さのとおりに置き、中心は前後・左右の真ん中', (_, length, bottom) => {
    const mesh = new THREE.Mesh(carGeometry(THREE, length, bottom), new THREE.MeshBasicMaterial());
    addAccents(THREE, mesh, '#D7263D');
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect(box.min.y).toBeCloseTo(bottom, 5);
    const { x, y, z } = box.getSize(new THREE.Vector3());
    // 番号札とライトが、車体の前後に 1% ずつ出る
    expect(x / length).toBeGreaterThanOrEqual(1);
    expect(x / length).toBeLessThan(1.02);
    expect(y / length).toBeCloseTo(0.45, 2);
    expect(z / length).toBeGreaterThan(0.4);
    expect(z / length).toBeLessThan(0.45);
    const center = box.getCenter(new THREE.Vector3());
    expect(center.x).toBeCloseTo(0, 2);
    expect(center.z).toBeCloseTo(0, 5);
  });

  it('いちばん大きい 3 倍を 4 m 先に置いても、見上げた屋根がラベルの文字の下の端より低い', () => {
    const mesh = new THREE.Mesh(carGeometry(THREE, 1.1, -0.25), new THREE.MeshBasicMaterial());
    const box = new THREE.Box3().setFromObject(mesh, true);
    expect((box.max.y * 3) / (4 - box.max.z * 3)).toBeLessThan((2 - 0.1) / 4);
  });

  it.each([
    ['前の席の窓', 'side', 0, 0.34, 'window'],
    ['後ろの席の窓', 'side', -0.24, 0.34, 'window'],
    ['窓の間の柱', 'side', -0.11, 0.34, 'body'],
    ['扉', 'side', 0, 0.15, 'body'],
    ['扉の取っ手', 'side', -0.06, 0.232, 'metal'],
    ['前のタイヤ', 'side', 0.29, 0.02, 'tire'],
    ['後ろのタイヤ', 'side', -0.29, 0.02, 'tire'],
    ['車輪の中心', 'side', 0.29, 0.095, 'metal'],
    ['車輪の上のすき間', 'side', 0.29, 0.2, 'tire'],
    ['前のライト（横から）', 'side', 0.48, 0.178, 'headlight'],
    ['前のライトの黒い縁', 'side', 0.48, 0.206, 'tire'],
    ['前のライトの黒い縁（前から）', 'front', 0.17, 0.151, 'tire'],
    ['後ろのライト（横から）', 'side', -0.48, 0.195, 'tailLight'],
    ['ボンネットの上', 'side', 0.4, 0.35, null],
    ['車体の下', 'side', 0, 0.03, null],
    ['反対側の前の席の窓', 'far', 0, 0.34, 'window'],
    ['反対側の前のライト', 'far', -0.48, 0.178, 'headlight'],
    ['前のライト', 'front', 0.17, 0.178, 'headlight'],
    ['前の番号札', 'front', 0, 0.125, 'metal'],
    ['前の窓', 'front', 0, 0.34, 'window'],
    ['後ろのライト', 'rear', 0.17, 0.195, 'tailLight'],
    ['後ろの番号札', 'rear', 0, 0.125, 'metal'],
    ['後ろの窓', 'rear', 0, 0.34, 'window'],
    ['屋根', 'top', -0.1, 0, 'body'],
    ['ボンネット', 'top', 0.36, 0, 'body'],
    ['上から見た前の窓', 'top', 0.14, 0, 'window'],
  ] as const)('%sは、決めた部分に見える', (_, from, u, v, expected) => {
    expect(seen(from, u, v)).toBe(expected);
  });

  it.each([
    ['#D7263D', 'd6ecf5'],
    ['#FFFFFF', '24384a'],
    ['#FFC83D', '24384a'],
    ['#111111', 'd6ecf5'],
    ['#1F3A6B', 'd6ecf5'],
  ])('車体の色が %s のとき、窓は #%s、ほかの部分はいつも同じ色になる', (color, glass) => {
    const colors = car(color).trims.map((t: { material: { color: { getHexString(): string } } }) =>
      t.material.color.getHexString(),
    );
    expect(colors).toEqual([glass, '1a1a1a', 'e4e8ec', 'fff0b8', 'd7263d']);
  });

  it('どの色の車体でも、どの発光・どの面でも、窓と見分けられる', () => {
    expect(weakAccents(carGeometry(THREE, 1, 0))).toEqual([]);
  });

  it('全部の部分の発光は、描くたびに車体の発光にそろう', () => {
    const { mesh, trims } = car();
    expect(trims).toHaveLength(5);
    for (const emissiveIntensity of [0.15, GLOW_EMISSIVE, 1]) {
      Object.assign(mesh.material, { emissiveIntensity });
      for (const trim of trims) {
        trim.onBeforeRender();
        expect(trim.material.emissiveIntensity).toBe(emissiveIntensity);
      }
    }
  });

  it.each([
    ['扉', 0, 0.15],
    ['窓', 0, 0.34],
    ['タイヤ', 0.29, 0.02],
    ['ライト', 0.48, 0.178],
  ])('%sを押すと、車を押したことになる', (_, x, y) => {
    const { mesh } = car();
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: { object: unknown }) => h.object === mesh)).toBe(true);
  });

  it('面はどれも外を向く（裏返しだと、画面で欠けて見える）', () => {
    const { mesh, trims } = car();
    for (const { geometry } of [mesh, ...trims]) expect(flippedFaces(geometry)).toBe(0);
  });
});

describe('spinShape（360 度の自転。balloon-shape.md の R3）', () => {
  const upAfterSpin = (shape: string, seconds: number) => {
    const mesh = new THREE.Object3D();
    for (let t = 0; t < seconds; t += 0.05) spinShape(shape, mesh, 0.05, 0);
    return { mesh, up: new THREE.Vector3(0, 1, 0).applyEuler(mesh.rotation) };
  };

  it.each([
    'balloon',
    'gift',
    'christmasTree',
    'daruma',
    'cake',
    'treasureChest',
    'snowman',
    'trophy',
    'house',
    'car',
  ])('%s は縦の軸だけで回り、何秒たっても上下が変わらない', (shape) => {
    const { mesh, up } = upAfterSpin(shape, 12);
    expect(up.y).toBeCloseTo(1, 5);
    expect(mesh.rotation.y).toBeCloseTo(7.2, 1);
  });

  it('ほかの形は、いままでどおり横の軸でも回る', () => {
    const { mesh, up } = upAfterSpin('box', 12);
    expect(up.y).toBeLessThan(-0.9);
    expect(mesh.rotation.x).toBeCloseTo(3, 1);
    expect(mesh.rotation.y).toBeCloseTo(7.2, 1);
  });

  it.each(['balloon', 'box'])('%s は、見つけたときの勢い（boost）の分だけ速く回る', (shape) => {
    const mesh = new THREE.Object3D();
    spinShape(shape, mesh, 0.1, 10);
    expect(mesh.rotation.y).toBeCloseTo(1.06, 5);
  });
});

describe('faceViewer（animal-shapes.md の R3・daruma-shape.md の R3）', () => {
  const placedAtRight45 = () => {
    const holder = new THREE.Group();
    const d = 4 * Math.SQRT1_2;
    holder.position.set(d, 0, -d);
    return holder;
  };

  it.each(['fish', 'bird', 'daruma', 'treasureChest', 'snowman', 'trophy', 'house', 'car'])(
    '右 45 度に置いた %s の表は、体験する人のいる原点を向く',
    (shape) => {
      const holder = placedAtRight45();
      faceViewer(shape, holder);
      const front = new THREE.Vector3(0, 0, 1).applyEuler(holder.rotation);
      expect(front.x).toBeCloseTo(-Math.SQRT1_2, 5);
      expect(front.z).toBeCloseTo(Math.SQRT1_2, 5);
    },
  );

  it.each([
    ['右 90 度', 4, 0],
    ['後ろ', 0, 4],
    ['左 90 度', -4, 0],
    ['正面', 0, -4],
  ])('%s に置いただるまの顔は、体験する人のいる原点を向く', (_, x, z) => {
    const holder = new THREE.Group();
    holder.position.set(x, 1, z);
    faceViewer('daruma', holder);
    const front = new THREE.Vector3(0, 0, 1).applyEuler(holder.rotation);
    expect(front.x).toBeCloseTo(-x / 4, 5);
    expect(front.z).toBeCloseTo(-z / 4, 5);
  });

  it('表の無い形は向きを変えない', () => {
    const holder = placedAtRight45();
    faceViewer('box', holder);
    expect(holder.rotation.y).toBe(0);
  });
});

describe('ランタイムの形の表', () => {
  // 1 つでも漏れると、その形を使ったページ・編集画面が止まる。どのファイルもブラウザでしか動かないので、文字で確かめる
  it.each(['ar360.js', 'image-tracking.js', 'scene-editor.js'])(
    '%s は設定で選べる形をすべて作れる',
    (file) => {
      const source = readFileSync(`runtime/${file}`, 'utf8');
      const table = source.match(/const GEOMETRIES = \{\n([\s\S]*?)\n\};/)?.[1] ?? '';
      const names = [...table.matchAll(/^ {2}(\w+): \(/gm)].map((m) => m[1]);
      expect(names).toEqual([...OBJECT_SHAPES]);
    },
  );

  // 360 度は上の端が 0.5（ラベルの高さの前提）、画像トラッキングはひもの先が画像の面に着く（balloon-shape.md の決定 4・gift-shape.md の決定 3）
  it.each([
    ['ar360.js', 'balloon: (T) => balloonGeometry(T, 1.2, -0.7),'],
    ['scene-editor.js', 'balloon: () => balloonGeometry(THREE, 1.2, -0.7),'],
    ['image-tracking.js', 'balloon: (T) => balloonGeometry(T, 1, -0.25),'],
    ['ar360.js', 'gift: (T) => giftGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'gift: () => giftGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'gift: (T) => giftGeometry(T, 1, -0.25),'],
    ['ar360.js', 'christmasTree: (T) => christmasTreeGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'christmasTree: () => christmasTreeGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'christmasTree: (T) => christmasTreeGeometry(T, 1, -0.25),'],
    ['ar360.js', 'daruma: (T) => darumaGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'daruma: () => darumaGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'daruma: (T) => darumaGeometry(T, 1, -0.25),'],
    ['ar360.js', 'cake: (T) => cakeGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'cake: () => cakeGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'cake: (T) => cakeGeometry(T, 1, -0.25),'],
    ['ar360.js', 'treasureChest: (T) => treasureChestGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'treasureChest: () => treasureChestGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'treasureChest: (T) => treasureChestGeometry(T, 1, -0.25),'],
    ['ar360.js', 'snowman: (T) => snowmanGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'snowman: () => snowmanGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'snowman: (T) => snowmanGeometry(T, 1, -0.25),'],
    ['ar360.js', 'trophy: (T) => trophyGeometry(T, 1, -0.5),'],
    ['scene-editor.js', 'trophy: () => trophyGeometry(THREE, 1, -0.5),'],
    ['image-tracking.js', 'trophy: (T) => trophyGeometry(T, 1, -0.25),'],
    ['ar360.js', 'house: (T) => houseGeometry(T, 1, -0.5),'],
    ['ar360.js', 'car: (T) => carGeometry(T, 1.1, -0.25),'],
    ['scene-editor.js', 'house: () => houseGeometry(THREE, 1, -0.5),'],
    ['scene-editor.js', 'car: () => carGeometry(THREE, 1.1, -0.25),'],
    ['image-tracking.js', 'house: (T) => houseGeometry(T, 1, -0.25),'],
    ['image-tracking.js', 'car: (T) => carGeometry(T, 1, -0.25),'],
  ])(
    '%s の風船・プレゼント箱・クリスマスツリー・だるま・ケーキ・宝箱・雪だるま・優勝カップ・家の高さと下の端は決めた値: %s',
    (file, row) => {
      expect(readFileSync(`runtime/${file}`, 'utf8')).toContain(row);
    },
  );

  it('画像トラッキングでは、目・リボン・飾りも体と一緒に現れる（登場の仕方の対象にする）', () => {
    const source = readFileSync('runtime/image-tracking.js', 'utf8');
    expect(source).toMatch(
      /for \(const accent of addAccents\(THREE, mesh, spec\.color\)\) \{?\s*track\(part, accent\.material\);/,
    );
  });

  it('360 度の自転は、設定の形で回し方を決める', () => {
    const source = readFileSync('runtime/ar360.js', 'utf8');
    expect(source).toContain('shape: spec.shape,');
    expect(source).toContain('if (o.rotates && !o.grab) spinShape(o.shape, o.mesh, dt, o.spin);');
  });
});
