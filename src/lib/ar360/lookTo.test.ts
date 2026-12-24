// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { differenceTo, lookTo, openArea, viewFrom, wayTo } from '../../../runtime/ar360.js';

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

describe('viewFrom（カメラから見た場所。info-tour.md の R5）', () => {
  it('正面の物を 30 度見下ろすと、30 度上に見える', () => {
    const { x, y, z } = viewFrom(0, 0, -30 * DEG, 0);
    expect(x).toBeCloseTo(0);
    expect(Math.atan2(y, -z) / DEG).toBeCloseTo(30);
  });

  it('右を上げて傾けると、右の物は下に寄り、上の物は右に寄って見える', () => {
    const right = viewFrom(45 * DEG, 0, 0, 90 * DEG);
    expect(right.x).toBeCloseTo(0);
    expect(right.y).toBeCloseTo(-Math.SQRT1_2);
    const up = viewFrom(0, 45 * DEG, 0, 90 * DEG);
    expect(up.x).toBeCloseTo(Math.SQRT1_2);
    expect(up.y).toBeCloseTo(0);
  });
});

describe('differenceTo（いまの向きから物までの差。info-tour.md の R5）', () => {
  it('左右は近いほう、上下は見上げる角度の差を返す', () => {
    const { turn, rise, pitch } = differenceTo(at(350, 2, 2), 20 * DEG, -10 * DEG);
    expect(turn / DEG).toBeCloseTo(-30);
    expect(rise / DEG).toBeCloseTo(55);
    expect(pitch / DEG).toBeCloseTo(-10);
  });

  it('ほぼ真下・真上の物は、見回せる上限（80 度）で止めずに、本当の角度で返す', () => {
    expect(differenceTo(at(180, 0.1, -1.5), 0, 0).rise / DEG).toBeCloseTo(-86.19);
    expect(differenceTo(at(180, 0.2, 4), 0, 0).rise / DEG).toBeCloseTo(87.14);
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

describe('wayTo（説明の出ている物がどちらにあるか。info-tour.md の R5）', () => {
  const area = { width: 0.5, above: 1, below: 0.2, raise: 20 * DEG };
  it.each([
    ['中央', { x: 0, y: 0, z: -2 }],
    ['右上の端', { x: 0.9, y: 1.9, z: -2 }],
    ['下の端', { x: 0, y: -0.39, z: -2 }],
  ])('見える所（%s）にあれば、何も出さない', (_name, view) => {
    expect(wayTo(view, area, { turn: 0, rise: 0, pitch: 0, roll: 0, shaky: true })).toBe('');
  });

  // 画面の左右の端は 26.6 度
  it.each([
    [100, 0, '右のほうにあります'],
    [27, 50, '右のほうにあります'],
    [-27, 50, '左のほうにあります'],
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
    expect(
      wayTo(view, area, {
        turn: turn * DEG,
        rise: rise * DEG,
        pitch: -60 * DEG,
        roll: 0,
        shaky: true,
      }),
    ).toBe(text);
  });

  // 真下・真上の近くでは、手のわずかな揺れで方角が大きく変わる。先に起こしてもらい、起きたら左右・後ろを案内する
  it.each([
    [-61, 0, 94, '上のほうにあります'],
    [-85, 100, 85, '上のほうにあります'],
    [-90, 180, 90, '上のほうにあります'],
    [61, -100, -61, '下のほうにあります'],
    // 後ろの低い所の物へも、先に起こしてもらう（さらに下げさせると、後ろの案内にたどり着けない）
    [-65, 180, 12, '上のほうにあります'],
    [-63, 90, 7, '上のほうにあります'],
    [65, 180, 10, '下のほうにあります'],
  ])(
    '%i 度を見ているときは、方角の差が %i 度でも、起こす向きだけを案内する',
    (pitch, turn, rise, text) => {
      const difference = {
        turn: turn * DEG,
        rise: rise * DEG,
        pitch: pitch * DEG,
        roll: 0,
        shaky: true,
      };
      expect(wayTo({ x: 3, y: 0, z: 2 }, area, difference)).toBe(text);
    },
  );

  // 縦持ちのスマホで、斜め前の低い所の物。どの傾きから始めても、横に傾けて持っていても、案内のとおりに動けば見える
  it.each(
    [0, 10, -10, 25, -25].flatMap((roll) =>
      [-10, -53, -59, -62, -74, -89].map((from): [number, number] => [roll, from]),
    ),
  )('横に %i 度傾けて %i 度から案内のとおりに動くと、斜め前の低い所の物が見える', (roll, from) => {
    const phone = { width: 0.27, above: 0.5, below: 0.06, raise: 12 * DEG };
    for (const [azimuth, height] of [
      [40, -63],
      [21, -45],
      [23.5, -45],
      [-24, -45],
    ] as const) {
      let pitch = from * DEG;
      let turn = azimuth * DEG;
      let text = '';
      for (let i = 0; i < 200; i++) {
        const view = viewFrom(turn, height * DEG, pitch, roll * DEG);
        const difference = { turn, rise: height * DEG - pitch, pitch, roll: roll * DEG };
        text = wayTo(view, phone, { ...difference, shaky: true });
        if (text === '上のほうにあります') pitch += DEG;
        else if (text === '下のほうにあります') pitch -= DEG;
        else if (text === '右のほうにあります') turn -= DEG;
        else if (text === '左のほうにあります') turn += DEG;
        else break;
      }
      expect(text).toBe('');
    }
  });

  // 真下を 15 度越えると、方角の差と横の傾きが 180 度になる
  it.each([
    [-75, '上のほうにあります'],
    [75, '下のほうにあります'],
  ])(
    '真下・真上を越えて %i 度を見ているときは、深く向けて見る物でも、起こす向きを案内する',
    (pitch, text) => {
      const phone = { width: 0.27, above: 0.5, below: 0.06, raise: 12 * DEG };
      const height = Math.sign(pitch) * 76;
      const difference = { turn: Math.PI, rise: (height - pitch) * DEG, pitch: pitch * DEG };
      const view = viewFrom(Math.PI, height * DEG, pitch * DEG, Math.PI);
      expect(wayTo(view, phone, { ...difference, roll: Math.PI, shaky: true })).toBe(text);
    },
  );

  // 844×340 の横向きで、長い説明のカードが上の部品の近くまで届き、空いた所が狭い
  it('空いた所の狭い横長の画面を 30 度傾けて持っていても、案内のとおりに動けば見える', () => {
    const narrow = openArea(60 * DEG, 2.48, 0.2, 0.25);
    const seen = [-50, -20, 0, 30].map((from) => {
      let pitch = from * DEG;
      for (let i = 0; i < 100; i++) {
        const difference = { turn: 0, rise: -pitch, pitch, roll: 30 * DEG, shaky: true };
        const text = wayTo(viewFrom(0, 0, pitch, 30 * DEG), narrow, difference);
        if (text === '') return true;
        pitch += text === '上のほうにあります' ? DEG : -DEG;
      }
      return false;
    });
    expect(seen).toEqual([true, true, true, true]);
  });

  // 縦の画角 60 度・横長の画面。見下ろす角度 76 度の物を中央に映すには 82 度見下ろすが、ドラッグでは 80 度まで
  it.each([
    [180, -76, '後ろのほうにあります'],
    [100, -76, '右のほうにあります'],
    [0, -76, '下のほうにあります'],
    [180, -89, '後ろのほうにあります'],
    [5, -89, '下のほうにあります'],
  ])(
    'ドラッグで、方角の差 %i 度・見上げる角度 %i 度の物は、見回せる上限までで見えるかで決める',
    (turn, height, text) => {
      const wide = { width: 1, above: 0.45, below: 0.05, raise: 11 * DEG };
      const pitch = -40 * DEG;
      const difference = {
        turn: turn * DEG,
        rise: height * DEG - pitch,
        pitch,
        roll: 0,
        shaky: false,
      };
      expect(wayTo({ x: 0, y: -1, z: 1 }, wide, difference)).toBe(text);
    },
  );

  it('足元の物を見せるのにもっと下げる必要があるときは、深く下を見ていても「下」と案内する', () => {
    // 66 度見下ろす物を、見える所の中央（20 度上）に映すには、86 度見下ろす
    const difference = { turn: 0, rise: -5 * DEG, pitch: -61 * DEG, roll: 0, shaky: true };
    expect(wayTo({ x: 0, y: -1, z: -2 }, area, difference)).toBe('下のほうにあります');
  });

  it('ドラッグで見回しているときは、方角が定まっているので、深く下を見ていても左右を案内する', () => {
    const difference = { turn: -60 * DEG, rise: 13 * DEG, pitch: -63 * DEG, roll: 0, shaky: false };
    expect(wayTo({ x: -3, y: 0, z: -2 }, area, difference)).toBe('左のほうにあります');
  });
});
