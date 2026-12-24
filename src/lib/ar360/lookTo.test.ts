// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { facingOf, lookTo, openArea, wayTo } from '../../../runtime/ar360.js';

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

describe('facingOf（スマホを寝かせても傾けても変わらない、向いている方角と見上げる角度。info-tour.md の R5）', () => {
  /** 方角 yaw を向き、pitch だけ見上げ、画面を右へ roll だけ傾けたカメラの、視線と上の向き */
  const pose = (yaw: number, pitch: number, roll = 0) => {
    const [sinYaw, cosYaw] = [Math.sin(yaw * DEG), Math.cos(yaw * DEG)];
    const [sin, cos] = [Math.sin(pitch * DEG), Math.cos(pitch * DEG)];
    const [sinRoll, cosRoll] = [Math.sin(roll * DEG), Math.cos(roll * DEG)];
    return [
      { x: cos * sinYaw, y: sin, z: -cos * cosYaw },
      {
        x: -sin * sinYaw * cosRoll + cosYaw * sinRoll,
        y: cos * cosRoll,
        z: sin * cosYaw * cosRoll + sinYaw * sinRoll,
      },
    ] as const;
  };
  it.each([0, 45, -45, -60, -85, -90, -95, -105, 85, 95])(
    '見上げる角度が %i 度でも、右 100 度',
    (pitch) => {
      expect(facingOf(...pose(100, pitch)).yaw / DEG).toBeCloseTo(100);
    },
  );

  it.each([
    [-60, 25],
    [-60, -30],
    [-45, 90],
    [-69, 30],
    [-71, 30],
    [-75, -30],
    [-85, 20],
    [-95, 30],
    [80, 30],
    [30, 40],
  ])('%i 度を見て、画面を %i 度傾けても、右 100 度', (pitch, roll) => {
    expect(facingOf(...pose(100, pitch, roll)).yaw / DEG).toBeCloseTo(100);
  });

  it('見上げる角度を返す。計算の誤差で真下をわずかに越えても、数になる', () => {
    expect(facingOf(...pose(0, 34)).pitch / DEG).toBeCloseTo(34);
    const down = { x: 0, y: -1.0000000000000002, z: 0 };
    expect(facingOf(down, { x: 0, y: 0, z: -1 }).pitch / DEG).toBeCloseTo(-90);
  });
});

describe('wayTo（説明の出ている物がどちらにあるか。info-tour.md の R5）', () => {
  const area = { width: 0.5, above: 1, below: 0.2, raise: 20 * DEG };
  it.each([
    ['中央', { x: 0, y: 0, z: -2 }],
    ['右上の端', { x: 0.9, y: 1.9, z: -2 }],
    ['下の端', { x: 0, y: -0.39, z: -2 }],
  ])('見える所（%s）にあれば、何も出さない', (_name, view) => {
    expect(wayTo(view, area, { turn: 0, rise: 0 })).toBe('');
  });

  // 画面の左右の端は 26.6 度
  it.each([
    [100, 0, '右のほうにあります'],
    [27, 50, '右のほうにあります'],
    [-27, 0, '左のほうにあります'],
    [-134, 0, '左のほうにあります'],
    [136, 0, '後ろのほうにあります'],
    [-136, 60, '後ろのほうにあります'],
    [0, 94, '上のほうにあります'],
    [26, -40, '下のほうにあります'],
    // 視線より上でも、見える所の中央（20 度上）より下なら、カードの裏にある
    [0, 19, '下のほうにあります'],
    [0, 21, '上のほうにあります'],
  ])('見える所に無ければ、方角の差 %i 度・見上げる角度の差 %i 度から「%s」', (turn, rise, text) => {
    // 60 度下を向いていると、正面の上のほうの物も、カメラから見ると後ろ（z が正）にある
    const view = { x: 0, y: 3, z: 0.5 };
    expect(wayTo(view, area, { turn: turn * DEG, rise: rise * DEG })).toBe(text);
  });
});
