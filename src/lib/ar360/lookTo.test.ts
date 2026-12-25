// @vitest-environment node
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { arrowSpot, arrowTo, lookTo, openArea, sideBehind } from '../../../runtime/ar360.js';

const DEG = Math.PI / 180;
/** 方角（度）・距離・高さに置いた物の場所 */
const at = (azimuth: number, distance: number, height = 0) => ({
  x: Math.sin(azimuth * DEG) * distance,
  y: height,
  z: -Math.cos(azimuth * DEG) * distance,
});

describe('lookTo（物を画面の中央に映す向き。editor-look-at-selected.md の R2）', () => {
  it.each([
    ['正面から右', 0, 90, 90],
    ['正面から左', 0, 270, -90],
    ['北をまたいで右', 350, 100, 460],
    ['北をまたいで左', 10, 300, -60],
    ['何周も見回した後', 730, 20, 740],
    ['左に何周も見回した後', -730, 350, -730],
  ])('%s: %i 度を向いていて方角 %i 度なら、近い方から回って %i 度', (_name, from, azimuth, to) => {
    expect(lookTo(at(azimuth, 3), from * DEG).yaw / DEG).toBeCloseTo(to);
  });

  it('真後ろへは 180 度だけ回る', () => {
    expect(Math.abs(lookTo(at(180, 3), 0).yaw / DEG)).toBeCloseTo(180);
  });

  it('高さに合わせて見上げる・見下ろす', () => {
    expect(lookTo(at(90, 2, 2), 0).pitch / DEG).toBeCloseTo(45);
    expect(lookTo(at(90, 2, -2), 0).pitch / DEG).toBeCloseTo(-45);
  });

  it('ほぼ真上・真下でも、見回せる上限（80 度）まで', () => {
    expect(lookTo(at(0, 1, 5), 0).pitch / DEG).toBeCloseTo(78.69);
    expect(lookTo(at(0, 0.5, 5), 0).pitch / DEG).toBeCloseTo(80);
    expect(lookTo(at(0, 0.1, -2), 0).pitch / DEG).toBeCloseTo(-80);
  });

  it('raise の角度だけ、画面の中央より上に映す（info-tour.md の R4）', () => {
    expect(lookTo(at(90, 2, 2), 0, 15 * DEG).pitch / DEG).toBeCloseTo(30);
    expect(lookTo(at(0, 0.1, -2), 0, 15 * DEG).pitch / DEG).toBeCloseTo(-80);
  });
});

describe('openArea（説明のカードの上の、物が見える所。info-tour.md の R4・R5）', () => {
  // 上下の画角 90 度なら、画面の端は 1 m 先で中央から 1 m
  it('カードが下の 4 割を占めれば、上の端から 6 割までと、その中央を見る角度を返す', () => {
    const area = openArea(90 * DEG, 0.5, 0, 0.6);
    expect(area.width).toBeCloseTo(0.5);
    expect(area.above).toBeCloseTo(1);
    expect(area.below).toBeCloseTo(0.2);
    // 空いた所の中央は、画面の上の端から 3 割 = 中央から 0.4 上
    expect(area.raise / DEG).toBeCloseTo(21.8);
  });

  it('カードが半分より上まで来たら、中央より上だけを見える所とする', () => {
    expect(openArea(90 * DEG, 2, 0, 0.4).below).toBeCloseTo(-0.2);
  });
});

describe('openArea（上の端の部品）', () => {
  it('上の端の部品（方角の目盛りなど）に隠れる所も除く', () => {
    const area = openArea(90 * DEG, 0.5, 0.1, 0.6);
    expect(area.above).toBeCloseTo(0.8);
    expect(area.below).toBeCloseTo(0.2);
    // 空いた所の中央は、画面の上の端から 3.5 割 = 中央から 0.3 上
    expect(area.raise / DEG).toBeCloseTo(16.7);
  });

  // 844×340 の横向きで長い説明を開くと、カードの上の端が 45 px、目盛りの下の端が 58 px になる
  it('カードが上の部品まで届いて空いた所が無くても、物を映す位置は見える所に入る', () => {
    const { above, below, raise } = openArea(60 * DEG, 844 / 340, 58 / 340, 45 / 340);
    expect(Math.tan(raise)).toBeLessThan(above);
    expect(Math.tan(raise)).toBeGreaterThan(-below);
  });
});

describe('arrowTo（説明の出ている物を指す矢印の向き。info-tour.md の R5）', () => {
  type Area = ReturnType<typeof openArea>;
  type Pose = { pitch: number; roll?: number };
  // 縦持ちのスマホで、カードが画面の下の 4 割を占める
  const phone = openArea(60 * DEG, 0.46, 0.07, 0.6);
  /** 正面から見上げる角度 pitch（真下を越えたら -90 より小さい）・横の傾き roll（右の端が上がると正）のカメラ（角度は度） */
  const hold = ({ pitch, roll = 0 }: Pose) => {
    const camera = new THREE.PerspectiveCamera();
    camera.quaternion.setFromEuler(new THREE.Euler(pitch * DEG, 0, roll * DEG, 'YXZ'));
    return camera;
  };
  const axes = ({ quaternion }: ReturnType<typeof hold>) => ({
    right: new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion),
    up: new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion),
    forward: new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion),
  });
  const placeOf = (turn: number, height: number) =>
    at(turn, Math.cos(height * DEG) * 3, Math.sin(height * DEG) * 3);
  /** 方角 turn・見上げる角度 height の物を指す矢印の向き（度。右が 0、上が 90）。見えていれば null */
  const arrow = (turn: number, height: number, pose: Pose, area = phone) => {
    const camera = axes(hold(pose));
    const place = placeOf(turn, height);
    const angle = arrowTo(place, camera, area, sideBehind(place, camera, 0));
    return angle === null ? null : Math.round(angle / DEG);
  };

  it.each([
    ['中央', { x: 0, y: 0.3, z: -2 }],
    ['右上の端', { x: 0.53, y: 0.98, z: -2 }],
    ['下の端', { x: 0, y: -0.23, z: -2 }],
  ])('見える所（%s）にあれば null', (_name, place) => {
    expect(arrowTo(place, axes(hold({ pitch: 0 })), phone, 0)).toBeNull();
  });

  it.each([
    ['左右の外', { x: 0.54, y: 0.3, z: -2 }],
    ['上の部品の裏', { x: 0, y: 1, z: -2 }],
    ['カードの裏', { x: 0, y: -0.24, z: -2 }],
  ])('%s にあれば、向きを返す', (_name, place) => {
    expect(arrowTo(place, axes(hold({ pitch: 0 })), phone, 0)).not.toBeNull();
  });

  it('右の端にだけ帯があれば、右は帯の手前まで、左は画面の端までを見える所とみなす（find-game-hint.md の R4）', () => {
    const [width, from, to] = [844, 0, 752];
    const wide = openArea(60 * DEG, width / 390, 0, 1);
    const area = {
      ...wide,
      left: wide.width * (1 - from / (width / 2)),
      right: wide.width * (to / (width / 2) - 1),
    };
    const at1m = (px: number) => ({ x: wide.width * (px / (width / 2) - 1), y: 0, z: -1 });
    const point = (px: number) => arrowTo(at1m(px), axes(hold({ pitch: 0 })), area, 0);
    expect(point(740)).toBeNull();
    expect(point(764)).toBeCloseTo(0);
    expect(point(2)).toBeNull();
    expect(point(-10)).toBeCloseTo(Math.PI);
  });

  it.each([
    ['上', 0, 45, 0, 90],
    ['下', 0, -45, 0, -90],
    ['右後ろ', 100, 0, 0, 0],
    ['左後ろ', -100, 0, 0, 180],
    // 頭の上を越える向きではなく、体を回す向き
    ['後ろの高い所', 170, 45, 0, 0],
    // 手元を見ていると、正面の物もカメラから見ると後ろに来る
    ['正面（60 度下を見ている）', 0, 34, -60, 90],
    ['正面（真下を見ている）', 0, 0, -90, 90],
    ['正面（真下を越えて寝かせている）', 0, 0, -105, 90],
    ['右後ろ（真下を見ている）', 100, 0, -90, 0],
    ['正面（真上を見ている）', 0, 0, 90, -90],
  ])('%s の物を指す', (_name, turn, height, pitch, angle) => {
    expect(arrow(turn, height, { pitch })).toBe(angle);
  });

  it('スマホを横に傾けて持っていても、画面の上で実際の向きを指す', () => {
    // 右の端が上がっているので、右の物は画面の右下にある
    expect(arrow(100, 0, { pitch: 0, roll: 30 })).toBe(-30);
    expect(arrow(100, 0, { pitch: 0, roll: 90 })).toBe(-90);
    expect(arrow(-100, 0, { pitch: 0, roll: 90 })).toBe(90);
  });

  it('真後ろの近くでは、先に指した側を指し続け、20 度を越えて離れたら近い側に替える', () => {
    const camera = axes(hold({ pitch: 0 }));
    const side = (turn: number, kept: number) => sideBehind(placeOf(turn, 0), camera, kept);
    expect([side(179, 0), side(-179, 0)]).toEqual([1, -1]);
    expect([side(-179, 1), side(-161, 1), side(-159, 1)]).toEqual([1, 1, -1]);
    expect([side(179, -1), side(161, -1), side(159, -1)]).toEqual([-1, -1, 1]);
    // 体の前に来たら忘れる
    expect([side(91, 1), side(89, 1), side(-89, -1)]).toEqual([1, 0, 0]);
  });

  it('視線より上にあっても、カードの裏なら下を指す', () => {
    const tallCard = openArea(60 * DEG, 0.46, 0.07, 0.4);
    expect(arrow(0, 4, { pitch: 0 }, tallCard)).toBe(-90);
    expect(arrow(0, 8, { pitch: 0 }, tallCard)).toBeNull();
  });

  describe('矢印のほうへ 1 度ずつ動かすと、どの持ち方から始めても見え、矢印は逆を向かない', () => {
    /** 見えるまで矢印のほうへ動かす。後ろにある間は体を回し、前に来たらスマホを矢印のほうへ動かす */
    const follow = (turn: number, height: number, pose: Pose, area: Area) => {
      const camera = hold(pose);
      const place = placeOf(turn, height);
      let before: number | null = null;
      let reversed = 0;
      let side = 0;
      for (let i = 0; i < 400; i++) {
        const { right, up, forward } = axes(camera);
        side = sideBehind(place, { up, forward }, side);
        const angle = arrowTo(place, { right, up, forward }, area, side);
        if (angle === null) return reversed < 2;
        if (before !== null && Math.cos(angle - before) < 0) reversed += 1;
        before = angle;
        const body = forward.clone().addScaledVector(up, -forward.y);
        if (body.x * place.x + body.z * place.z >= 0) {
          camera.rotateOnAxis(new THREE.Vector3(Math.sin(angle), -Math.cos(angle), 0), DEG);
        } else {
          const aim = right.multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
          const clockwise = body.x * aim.z - body.z * aim.x > 0;
          camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), clockwise ? -DEG : DEG);
        }
      }
      return false;
    };
    const AREAS = [
      ['縦持ち', phone],
      ['縦持ちで長いカード', openArea(60 * DEG, 0.46, 0.12, 0.42)],
      ['縦持ちで 2 倍に拡大', openArea(30 * DEG, 0.46, 0.12, 0.42)],
      // 844×340 の横向きで、長い説明のカードが上の部品の近くまで届く
      ['空いた所の狭い横長', openArea(60 * DEG, 2.48, 0.2, 0.25)],
    ] as const;
    it.each(
      AREAS.flatMap(([name, area]) => [0, 10, -20].map((roll) => [name, roll, area] as const)),
    )('%s・横に %i 度の傾き', (_name, roll, area) => {
      const stuck = [];
      for (const height of [-70, -47, 0, 45]) {
        for (const turn of [0, 21, 78, -100, 170]) {
          for (const pitch of [-94, -62, -18, 10]) {
            if (!follow(turn, height, { pitch, roll }, area)) stuck.push({ height, turn, pitch });
          }
        }
      }
      expect(stuck).toEqual([]);
    });
  });
});

describe('arrowSpot（矢印を置く所。info-tour.md の R5）', () => {
  const area = { left: 0, right: 400, top: 100, bottom: 500 };
  it.each([
    ['右', 0, 364, 300],
    ['左', 180, 36, 300],
    ['上', 90, 200, 136],
    ['下', -90, 200, 464],
    ['右上の角', 45, 364, 136],
  ])('%s を指すときは、見える所のその端に置く', (_name, angle, left, top) => {
    const spot = arrowSpot(angle * DEG, area);
    expect(spot.left).toBeCloseTo(left);
    expect(spot.top).toBeCloseTo(top);
  });

  it('左右の端に操作の帯があれば、その内側の端に置く（find-game-hint.md の R2）', () => {
    const between = { left: 92, right: 752, top: 60, bottom: 380 };
    expect(arrowSpot(0, between).left).toBeCloseTo(716);
    expect(arrowSpot(180 * DEG, between).left).toBeCloseTo(128);
    expect(arrowSpot(90 * DEG, between).left).toBeCloseTo(422);
  });

  it('見える所が矢印より低いときは、上下の真ん中に置く', () => {
    const low = { left: 0, right: 400, top: 100, bottom: 160 };
    for (const [angle, left] of [
      [0, 364],
      [90, 200],
      [180, 36],
    ] as const) {
      const spot = arrowSpot(angle * DEG, low);
      expect(spot.left).toBeCloseTo(left);
      expect(Math.abs(spot.top - 130)).toBeLessThanOrEqual(1);
    }
  });
});
