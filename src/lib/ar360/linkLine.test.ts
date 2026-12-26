import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createLinkLine,
  dotColor,
  linkDots,
  linkOrder,
  linkPath,
} from '../../../runtime/link-line.js';
import { editConfig } from '../../../test/editConfig';
import {
  type Ar360Config,
  keepOmitted,
  keptNotice,
  linksObjects,
  parseAr360Config,
} from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

type Item = Ar360Config['objects'][number];
type Features = Partial<Ar360Config['features']>;
function make(features: Features = {}, objects = editConfig.objects): Ar360Config {
  return { ...editConfig, objects, features: { ...editConfig.features, ...features } };
}

const DEG = Math.PI / 180;
/** 方角（度。右回り）と距離・高さから、置いた物の場所にする */
const spot = (deg: number, distance: number, y = 0, size = 1) => ({
  x: Math.sin(deg * DEG) * distance,
  y,
  z: -Math.cos(deg * DEG) * distance,
  size,
});
const degOf = (p: { x: number; z: number }) => Math.atan2(p.x, -p.z) / DEG;

describe('物をつなぐ線の設定（ar360-link-line.md の R1・R11）', () => {
  it('真偽値だけを受け付ける', () => {
    for (const config of [make({ linkLine: true }), make({ linkLine: false }), make()]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...make(), features: { ...make().features, linkLine: 'yes' } };
    expect(parseAr360Config(yes)).toEqual({
      ok: false,
      errors: ['features.linkLine: boolean にしてください'],
    });
  });

  it('省いた書き出しでは、見つけるゲームを ON にしても前の値を残し、やめ方を伝える', () => {
    for (const next of [make(), make({ findGame: true })]) {
      expect(keepOmitted(make({ linkLine: true }), next).features).toEqual({
        ...next.features,
        linkLine: true,
      });
      expect(keptNotice(make({ linkLine: true }), next)).toBe(
        'features.linkLine（true）は書かれていなかったので、前の値を残しました。置いた物をつなぐ線をやめるときは features.linkLine に false を書いてください。',
      );
    }
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    const on = make({ linkLine: true });
    const off = make({ linkLine: false });
    expect(keepOmitted(on, off)).toEqual(off);
    expect(keptNotice(on, off)).toBe('');
    expect(keptNotice(off, make())).toBe('');
    expect(keptNotice(make(), make())).toBe('');
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(make(), make({ linkLine: false }))).toBe(true);
    expect(sameConfig(make(), make({ linkLine: true }))).toBe(false);
  });
});

describe('つなぐ物（R2・R6）', () => {
  const [a, b, c, d] = editConfig.objects as [Item, Item, Item, Item];
  const orbiting = { ...b, orbit: 'slow' as const };
  const decoy = { ...d, decoy: true };

  it('並びの順につなぎ、周りを回る物と、見つけるゲームのはずれを飛ばす', () => {
    expect(linkOrder([a, b, c, d], false)).toEqual([0, 1, 2, 3]);
    expect(linkOrder([a, orbiting, c, decoy], false)).toEqual([0, 2, 3]);
    expect(linkOrder([a, orbiting, c, decoy], true)).toEqual([0, 2]);
  });

  it.each([
    [[a, b], {}, true],
    [[a], {}, false],
    [[a, orbiting], {}, false],
    [[a, decoy], {}, true],
    [[a, decoy], { findGame: true }, false],
    [[a, b], { linkLine: false }, false],
  ])('線が出る設定かの見分けが、体験の側とそろう（%#）', (objects, features, expected) => {
    const config = make({ linkLine: true, ...features }, objects);
    expect(linksObjects(config)).toBe(expected);
    if (config.features.linkLine) {
      expect(linkOrder(objects, config.features.findGame).length > 1).toBe(expected);
    }
  });
});

describe('使い方の文（R9）', () => {
  const guided = (features: Features, objects = editConfig.objects) => {
    const config = make(features, objects);
    const blocks = [...config.lp.blocks, { type: 'howTo' as const }];
    const page = renderAr360Page({ ...config, lp: { ...config.lp, blocks } });
    // 押すと開く欄の中だけを見る
    const more = page.match(/<details><summary><span>.*?<\/details>/s)?.[0] ?? '';
    expect(more).toContain('<p>');
    return more;
  };
  const ALL = '置いた物は、順番に線でつながっています。';
  const FOUND = '見つけた物は、順番に線でつながっていきます。';

  it('体験に合わせた文を出し、線が出ないときは出さない', () => {
    expect(guided({ linkLine: true })).toContain(ALL);
    expect(guided({ linkLine: true, findGame: true })).toContain(FOUND);
    expect(guided({ linkLine: true, findGame: true })).not.toContain(ALL);
    for (const page of [guided({}), guided({ linkLine: true }, editConfig.objects.slice(0, 1))]) {
      expect(page).not.toContain('順番に線でつなが');
    }
  });
});

describe('linkPath（R3）', () => {
  it('正面をまたぐ 2 つは、後ろへ回らずに近いほうを通る', () => {
    for (const [from, to] of [
      [350, 10],
      [10, 350],
    ] as const) {
      const at = linkPath(spot(from, 5), spot(to, 5));
      expect(degOf(at(0.5))).toBeCloseTo(0, 5);
      expect(degOf(at(0.25))).toBeCloseTo(from === 350 ? -5 : 5, 5);
    }
  });

  it.each([
    [0, 90],
    [90, 180],
    [200, -70],
    [137, -133],
  ])('方角 %d 度とその正反対は、立ち位置を突き抜けず、右へ回る', (from, middle) => {
    const at = linkPath(spot(from, 5), spot(from + 180, 5));
    expect(degOf(at(0.5))).toBeCloseTo(middle, 5);
    const nearest = Math.min(
      ...Array.from({ length: 101 }, (_, i) => Math.hypot(at(i / 100).x, at(i / 100).z)),
    );
    expect(nearest).toBeCloseTo(5, 5);
  });

  it('始まりと終わりは物の場所で、高さと距離は少しずつ変わる', () => {
    const [a, b] = [spot(20, 4, -1), spot(80, 10, 3)];
    const at = linkPath(a, b);
    for (const [k, p] of [
      [0, a],
      [1, b],
    ] as const) {
      expect(at(k).x).toBeCloseTo(p.x, 5);
      expect(at(k).y).toBeCloseTo(p.y, 5);
      expect(at(k).z).toBeCloseTo(p.z, 5);
    }
    expect(at(0.5).y).toBeCloseTo(1, 5);
    expect(Math.hypot(at(0.5).x, at(0.5).z)).toBeCloseTo(7, 5);
  });
});

/** 始めの位置から見て、隣り合う点の白い縁が重なるか */
function rimsTouch(dots: { x: number; y: number; z: number; radius: number }[]) {
  const looks = dots.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const rims = dots.map((p) => (p.radius * 1.5) / Math.hypot(p.x, p.y, p.z));
  return looks.some((p, i) => {
    const before = looks[i - 1];
    return before && p.angleTo(before) < (rims[i] as number) + (rims[i - 1] as number);
  });
}

describe('linkDots（R3・R4・R5）', () => {
  const a = spot(0, 5);
  const b = spot(72, 5);
  const apart = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) =>
    Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

  it('物に重ならず、物の間にほぼ等しい間隔で並ぶ', () => {
    const dots = linkDots(a, b);
    expect(dots.length).toBeGreaterThan(10);
    expect(Math.min(...dots.map((p) => Math.min(apart(a, p), apart(b, p))))).toBeGreaterThan(0.6);
    const gaps = dots.slice(1).map((p, i) => apart(dots[i] as typeof p, p));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.01);
  });

  it('大きい物の間では、すき間を広く空ける', () => {
    const big = linkDots({ ...a, size: 3 }, b);
    expect(Math.min(...big.map((p) => apart(a, p)))).toBeGreaterThan(1.8);
    expect(linkDots(a, a)).toEqual([]);
  });

  it.each([
    ['正面に並べる・4 m に 5 個', 15, 4],
    ['正面に並べる・5 m に 5 個', 15, 5],
    ['正面に並べる・6 m に 6 個', 12, 6],
    ['星座のように近い・7 m に 10 度おき', 10, 7],
    ['周りを一周・2 m に 12 個', 30, 2],
    ['周りを一周・3 m に 12 個', 30, 3],
  ])('物の間が狭くても、流れのどこでも点が真ん中に残る（%s）', (_, turn, distance) => {
    const counts = Array.from(
      { length: 50 },
      (_, i) =>
        linkDots(spot(0, distance), spot(turn, distance), i / 50).filter(
          (p) => Math.abs(p.k - 0.5) < 0.25,
        ).length,
    );
    // 端の点は大きさ 0 から現れるので、入れ替わる瞬間だけ 1 つ減る
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
    expect(counts.reduce((sum, n) => sum + n, 0) / counts.length).toBeGreaterThan(2.9);
  });

  it('間が狭いときも、点は大きい物から遠い側へ寄る', () => {
    const dots = linkDots(spot(0, 5, 0, 2), spot(20, 5));
    const middle = dots.reduce((sum, p) => sum + p.k, 0) / dots.length;
    expect(middle).toBeGreaterThan(0.52);
  });

  it('物の間がどれだけ狭くても、点は 3 つ前後残り、隣の点と白い縁がくっつかない', () => {
    const bad: string[] = [];
    for (const [near, far] of [
      [3, 3],
      [5, 5],
      [12, 12],
      [3, 8],
      [12, 3],
      [3, 15],
    ] as const) {
      for (const size of [0.3, 0.5, 1, 2]) {
        for (let turn = 4; turn <= 180; turn += 1) {
          const dots = linkDots(spot(0, near, 0, size), spot(turn, far, 0, size), 0.3);
          const touching = rimsTouch(dots);
          if (dots.length < 2 || touching) bad.push(`${turn} 度・${near} → ${far} m・${size}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('距離も高さも違う 2 つの間でも、隣の点と白い縁がくっつかない', () => {
    const bad: string[] = [];
    for (const [near, far] of [
      [3, 8],
      [12, 3],
      [2, 15],
      [15, 2],
    ] as const) {
      for (const [low, high] of [
        [0, 0],
        [-1, 2],
        [2, -1],
        [3, 3],
      ] as const) {
        for (let turn = 8; turn <= 180; turn += 4) {
          const dots = linkDots(spot(0, near, low, 0.3), spot(turn, far, high, 0.3), 0.3);
          const touching = rimsTouch(dots);
          if (touching) bad.push(`${turn} 度・${near} → ${far} m・高さ ${low} → ${high}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('間が狭いときだけ、点を小さくする', () => {
    const largest = (turn: number) =>
      Math.max(...linkDots(spot(0, 5, 0, 0.3), spot(turn, 5, 0, 0.3), 0.3).map((p) => p.radius));
    expect(largest(72)).toBeCloseTo(0.0075 * 5, 5);
    expect(largest(20)).toBeCloseTo(0.0075 * 5, 5);
    expect(largest(5)).toBeLessThan(0.0075 * 5 * 0.7);
    expect(largest(0.5)).toBeGreaterThan(0.0075 * 5 * 0.35);
  });

  it.each([
    [0, 3, 8, 1],
    [2, 3, 12, 1],
    [0, 3, 8, 0.3],
    [3, 3, 3, 3],
  ])(
    '同じ方角に重なる 2 つの間にも、詰まらない数の点が残る（%d 度・%d m → %d m・大きさ %d）',
    (turn, near, far, size) => {
      // 「歩いて近づく」で横へ回ると、間が見える
      const counts = Array.from(
        { length: 50 },
        (_, i) => linkDots(spot(0, near, 0, size), spot(turn, far, 0, size), i / 50).length,
      );
      expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
      expect(Math.max(...counts)).toBeLessThanOrEqual(5);
    },
  );

  it('遠い所の点ほど大きくし、始めの位置からは同じ大きさに見せる', () => {
    const middle = (distance: number) => {
      const dots = linkDots(spot(0, distance), spot(72, distance));
      return dots[Math.floor(dots.length / 2)]?.radius ?? 0;
    };
    expect(middle(15) / 15).toBeCloseTo(middle(3) / 3, 5);
    expect(middle(3)).toBeGreaterThan(0);
  });

  it('流れが 1 つ先の点まで進むと、始めと同じ並びに戻る（跳ねない）', () => {
    const still = linkDots(a, b, 0).map((p) => p.k);
    const moved = linkDots(a, b, 0.999999).map((p) => p.k);
    expect(moved.length).toBe(still.length);
    expect(Math.max(...moved.map((k, i) => Math.abs(k - (still[i] as number))))).toBeLessThan(
      0.0001,
    );
    const third = (flow: number) => linkDots(a, b, flow)[3]?.k ?? 0;
    expect(third(0.3)).toBeGreaterThan(third(0));
  });

  it('伸びている間は、前の物の側にだけ点がある', () => {
    expect(linkDots(a, b, 0, 0)).toEqual([]);
    const half = linkDots(a, b, 0, 0.5);
    expect(half.length).toBeGreaterThan(3);
    expect(Math.max(...half.map((p) => p.k))).toBeLessThanOrEqual(0.5);
    expect(linkDots(a, b, 0, 1).length).toBeGreaterThan(half.length);
  });

  it('端の点は小さくし、流れても急に現れない', () => {
    let jump = 0;
    let before = 0;
    for (let i = 0; i <= 500; i++) {
      const sum = linkDots(a, b, (i / 500) % 1).reduce((total, p) => total + p.radius, 0);
      if (i > 0) jump = Math.max(jump, Math.abs(sum - before));
      before = sum;
    }
    expect(jump).toBeLessThan(0.001);
  });
});

describe('createLinkLine（R2・R5・R6・R7）', () => {
  const places = [spot(0, 5), spot(90, 5), spot(180, 5)];
  const colors = [0xff0000, 0x0000ff, 0x00ff00];
  function start(options: { order?: number[]; still?: boolean; color?: () => number } = {}) {
    const world = new THREE.Group();
    const ready = [true, true, true];
    const line = createLinkLine(THREE, world, {
      order: [0, 1, 2],
      place: (i: number) => places[i],
      color: (i: number) => colors[i],
      ready: (i: number) => ready[i],
      still: false,
      ...options,
    });
    const [dots, rims] = world.children;
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.02) line?.update(0.02);
    };
    return { world, ready, line, dots, rims, run };
  }

  it('つなげる物が 2 つに満たなければ、何も足さない', () => {
    const { line, world } = start({ order: [1] });
    expect(line).toBeNull();
    expect(world.children).toEqual([]);
  });

  it('両端の物を出してよくなってから 0.8 秒で伸び、出してはいけなくなると消える', () => {
    const { ready, dots, rims, run } = start();
    ready[1] = false;
    run(2);
    expect(dots.count).toBe(0);
    ready[1] = true;
    ready[2] = false;
    run(0.4);
    const half = dots.count;
    expect(half).toBeGreaterThan(0);
    run(0.6);
    const one = dots.count;
    expect(one).toBeGreaterThan(half);
    ready[2] = true;
    run(1);
    expect(dots.count).toBeGreaterThan(one * 1.8);
    expect(rims.count).toBe(dots.count);
    ready.fill(false);
    run(0.02);
    expect([dots.count, rims.count]).toEqual([0, 0]);
    ready.fill(true);
    run(0.1);
    expect(dots.count).toBeLessThan(half);
  });

  it('ちょうど 0.8 秒で伸びきる', () => {
    const { dots, line } = start({ order: [0, 1] });
    const grown = (seconds: number) => {
      line?.update(seconds);
      const m = new THREE.Matrix4();
      dots.getMatrixAt(dots.count - 1, m);
      return degOf(new THREE.Vector3().setFromMatrixPosition(m));
    };
    // 流れが 1 つ先の点まで進む 1.6 秒の後と比べ、点の並びをそろえる
    const [early, end] = [grown(0.76), grown(0.04)];
    const full = grown(1.6);
    expect(end).toBeCloseTo(full, 3);
    expect(early).toBeLessThan(full - 1);
  });

  it('伸びきった後も、点は次の物の側へ流れ続ける', () => {
    const { dots, run, line } = start({ order: [0, 1] });
    run(1.6);
    const middle = () => {
      const m = new THREE.Matrix4();
      dots.getMatrixAt(10, m);
      return degOf(new THREE.Vector3().setFromMatrixPosition(m));
    };
    const before = middle();
    line?.update(0.4);
    expect(middle() - before).toBeGreaterThan(0.4);
    expect(middle() - before).toBeLessThan(0.9);
  });

  it('白い物どうしの点は、始めから終わりまで灰色にする', () => {
    const { dots, run } = start({ order: [0, 1], color: () => 0xffffff });
    run(1);
    const c = new THREE.Color();
    for (const i of [0, dots.count - 1]) {
      dots.getColorAt(i, c);
      expect(c.getHex()).toBe(0xb8b8b8);
    }
  });

  it('still なら、始めから全部を出し、点を動かさない', () => {
    const { dots, line, run } = start({ still: true });
    line?.update(0);
    const at = () => Array.from<number>(dots.instanceMatrix.array.slice(0, dots.count * 16));
    const first = at();
    expect(first.length).toBeGreaterThan(16 * 20);
    run(1);
    expect(at()).toEqual(first);
  });

  it('流れる点は、前の物の色から次の物の色へ変わる', () => {
    const { dots, run } = start({ order: [0, 1] });
    run(1);
    const color = (i: number) => {
      const c = new THREE.Color();
      dots.getColorAt(i, c);
      return c;
    };
    const [near, far] = [color(0), color(dots.count - 1)];
    expect(near.r).toBeGreaterThan(0.8);
    expect(near.b).toBeLessThan(0.2);
    expect(far.b).toBeGreaterThan(0.8);
    expect(far.r).toBeLessThan(0.2);
  });

  it('白に近い色だけを、白い縁と見分けられる暗さにする', () => {
    expect(dotColor(0xffffff)).toBe(0xb8b8b8);
    expect(dotColor(0xffe0e0)).toBe(0xd1b8b8);
    // 白の次に明るい黄・水色は、白とは見分けられるので変えない
    for (const vivid of [0xffff00, 0x00ffff, 0x0000ff, 0x000000, 0xb8b8b8]) {
      expect(dotColor(vivid)).toBe(vivid);
    }
  });

  it('白い縁は点より大きく、裏の面だけを描く', () => {
    const { dots, rims, run } = start();
    run(1);
    const scaleOf = (mesh: typeof dots) => {
      const m = new THREE.Matrix4();
      mesh.getMatrixAt(5, m);
      return m.getMaxScaleOnAxis();
    };
    expect(scaleOf(rims) / scaleOf(dots)).toBeCloseTo(1.5, 5);
    const material = rims.material;
    expect(material.side).toBe(THREE.BackSide);
    expect(material.color.getHex()).toBe(0xffffff);
  });
});
