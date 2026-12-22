import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addEye, FLAT_SHAPES, faceViewer, flatGeometry } from '../../../runtime/shapes.js';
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
});
