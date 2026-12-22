import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  addEye,
  balloonGeometry,
  FLAT_SHAPES,
  faceViewer,
  flatGeometry,
  spinShape,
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

describe('addEye（animal-shapes.md の R2）', () => {
  const meshOf = (shape: string) =>
    new THREE.Mesh(flatGeometry(THREE, shape, 1), new THREE.MeshBasicMaterial());

  it.each([
    ['#FFFFFF', '1a1a1a'],
    ['#F4D35E', '1a1a1a'],
    ['#7AE0FF', '1a1a1a'],
    ['#000000', 'ffffff'],
    ['#1B2A6B', 'ffffff'],
  ])('体の色が %s のとき、目の色は #%s', (color, eyeColor) => {
    expect(addEye(THREE, meshOf('fish'), color).material.color.getHexString()).toBe(eyeColor);
  });

  it.each(['fish', 'bird'])('%s の目は頭（右上）にあり、表と裏の両方から見える', (shape) => {
    const mesh = meshOf(shape);
    const eye = addEye(THREE, mesh, '#FFFFFF');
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
    const { x, y } = addEye(THREE, mesh, '#FFFFFF').position;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh)[0]?.object).toBe(mesh);
  });

  it('目の無い形には何も足さない', () => {
    for (const mesh of [meshOf('star'), new THREE.Mesh(new THREE.BoxGeometry())]) {
      expect(addEye(THREE, mesh, '#FFFFFF')).toBeNull();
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

describe('spinShape（360 度の自転。balloon-shape.md の R3）', () => {
  const upAfterSpin = (shape: string, seconds: number) => {
    const mesh = new THREE.Object3D();
    for (let t = 0; t < seconds; t += 0.05) spinShape(shape, mesh, 0.05, 0);
    return { mesh, up: new THREE.Vector3(0, 1, 0).applyEuler(mesh.rotation) };
  };

  it('風船は縦の軸だけで回り、何秒たってもひもが下に付いたまま', () => {
    const { mesh, up } = upAfterSpin('balloon', 12);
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

describe('faceViewer（animal-shapes.md の R3）', () => {
  const placedAtRight45 = () => {
    const holder = new THREE.Group();
    const d = 4 * Math.SQRT1_2;
    holder.position.set(d, 0, -d);
    return holder;
  };

  it.each(['fish', 'bird'])('右 45 度に置いた %s の表は、体験する人のいる原点を向く', (shape) => {
    const holder = placedAtRight45();
    faceViewer(shape, holder);
    const front = new THREE.Vector3(0, 0, 1).applyEuler(holder.rotation);
    expect(front.x).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(front.z).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('厚みのある形は向きを変えない', () => {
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

  // 360 度は上の端が 0.5（ラベルの高さの前提）、画像トラッキングはひもの先が画像の面に着く（balloon-shape.md の決定 4）
  it.each([
    ['ar360.js', 'balloon: (T) => balloonGeometry(T, 1.2, -0.7),'],
    ['scene-editor.js', 'balloon: () => balloonGeometry(THREE, 1.2, -0.7),'],
    ['image-tracking.js', 'balloon: (T) => balloonGeometry(T, 1, -0.25),'],
  ])('%s の風船の高さと下の端は決めた値: %s', (file, row) => {
    expect(readFileSync(`runtime/${file}`, 'utf8')).toContain(row);
  });

  it('360 度の自転は、設定の形で回し方を決める', () => {
    const source = readFileSync('runtime/ar360.js', 'utf8');
    expect(source).toContain('shape: spec.shape,');
    expect(source).toContain('if (o.rotates) spinShape(o.shape, o.mesh, dt, o.spin);');
  });
});
