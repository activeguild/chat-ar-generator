// @vitest-environment node
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { differenceTo, lookTo, openArea, wayTo } from '../../../runtime/ar360.js';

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
  // 縦持ちのスマホで、カードが画面の下の半分近くを占める
  const phone = { width: 0.27, above: 0.5, below: 0.06, raise: 12 * DEG };
  type Pose = { pitch: number; roll?: number; shaky?: boolean };
  /** 正面から見上げる角度 pitch（真下を越えたら -90 より小さい）・横の傾き roll で持ったスマホのカメラ（角度は度） */
  const hold = ({ pitch, roll = 0 }: Pose) => {
    const camera = new THREE.PerspectiveCamera();
    camera.quaternion.setFromEuler(new THREE.Euler(pitch * DEG, 0, roll * DEG, 'YXZ'));
    return camera;
  };
  /** 方角 turn・見上げる角度 height の物を、camera で見ているときに案内する文（角度は度） */
  const guideFrom = (
    camera: ReturnType<typeof hold>,
    turn: number,
    height: number,
    area = phone,
    shaky = true,
  ) => {
    camera.updateMatrixWorld(true);
    const { x, y, z } = at(turn, Math.cos(height * DEG), Math.sin(height * DEG));
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const facingUp = Math.asin(Math.max(-1, Math.min(1, forward.y)));
    return wayTo(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse), area, {
      ...differenceTo({ x, y, z }, Math.atan2(forward.x, -forward.z), facingUp),
      upright: camera.matrixWorld.elements[5],
      shaky,
    });
  };
  const guide = (turn: number, height: number, pose: Pose, area = phone) =>
    guideFrom(hold(pose), turn, height, area, pose.shaky);

  it.each([
    ['中央', { x: 0, y: 0, z: -2 }],
    ['右上の端', { x: 0.53, y: 0.99, z: -2 }],
    ['下の端', { x: 0, y: -0.11, z: -2 }],
  ])('見える所（%s）にあれば、何も出さない', (_name, view) => {
    expect(wayTo(view, phone, { turn: 0, rise: 0, pitch: 0, upright: 1, shaky: true })).toBe('');
  });

  // 画面の左右の端は 15.1 度
  it.each([
    [100, 0, 0, '右のほうにあります'],
    [16, 0, 0, '右のほうにあります'],
    [-16, 0, 0, '左のほうにあります'],
    [-134, 0, 0, '左のほうにあります'],
    [136, 0, 0, '後ろのほうにあります'],
    [-136, 0, -60, '後ろのほうにあります'],
    [14, 40, 0, '上のほうにあります'],
    [14, -40, 0, '下のほうにあります'],
    // 60 度下を向いていると、正面の上のほうの物も、カメラから見ると後ろにある
    [0, 34, -60, '上のほうにあります'],
  ])(
    '方角の差 %i 度・見上げる角度 %i 度の物は、%i 度を見ていれば「%s」',
    (turn, height, pitch, text) => {
      expect(guide(turn, height, { pitch })).toBe(text);
    },
  );

  it('視線より上にあっても、カードの裏なら「下」と案内する', () => {
    const tallCard = openArea(60 * DEG, 0.46, 0.07, 0.4);
    expect(guide(0, 4, { pitch: 0 }, tallCard)).toBe('下のほうにあります');
    expect(guide(0, 8, { pitch: 0 }, tallCard)).toBe('');
  });

  // 真下・真上の近くでは、手のわずかな揺れで方角が大きく変わる。先に起こしてもらい、起きたら左右・後ろを案内する
  it.each([
    [-61, 0, 33, '上のほうにあります'],
    [-85, 100, 0, '上のほうにあります'],
    [-90, 180, 0, '上のほうにあります'],
    [61, -100, 0, '下のほうにあります'],
    // 横・後ろの低い所の物へも、先に起こしてもらう（下げさせると、左右・後ろの案内にたどり着けない）
    [-65, 180, -53, '上のほうにあります'],
    [-63, 90, -56, '上のほうにあります'],
    [65, 180, 53, '下のほうにあります'],
  ])(
    '%i 度を見ているときは、方角の差が %i 度・見上げる角度 %i 度でも、起こす向きだけを案内する',
    (pitch, turn, height, text) => {
      expect(guide(turn, height, { pitch })).toBe(text);
    },
  );

  it('足元の物を見せるのにもっと下げる必要があるときは、深く下を見ていても「下」と案内する', () => {
    expect(guide(0, -70, { pitch: -61 })).toBe('下のほうにあります');
  });

  it.each([
    [-105, -76, '上のほうにあります'],
    [105, 76, '下のほうにあります'],
  ])(
    '真下・真上を越えて %i 度に寝かせているときは、深く向けて見る物でも、起こす向きを案内する',
    (pitch, height, text) => {
      expect(guide(0, height, { pitch })).toBe(text);
    },
  );

  it('真下の近くを見ているときも、後ろの高い所の物へは、逆さに回さず起こしてもらう', () => {
    for (const pitch of [-80, -85, -89, -95]) {
      for (const height of [70, 75, 80]) {
        expect(guide(180, height, { pitch })).toBe('上のほうにあります');
      }
    }
  });

  it.each([85, -85, 95])(
    '横倒し（%i 度）に持っていても、横の物は「右」「左」と案内する',
    (roll) => {
      const tallCard = openArea(60 * DEG, 0.46, 0.12, 0.42);
      for (const pitch of [-10, 0, 10]) {
        expect(guide(60, 0, { pitch, roll }, tallCard)).toBe('右のほうにあります');
        expect(guide(-60, 0, { pitch, roll }, tallCard)).toBe('左のほうにあります');
      }
    },
  );

  it.each([80, 89, 91, 100, -100])(
    '横倒し（%i 度）に持っていても、60 度の前後で足元の物の案内が入れ替わらない',
    (roll) => {
      const tallCard = openArea(60 * DEG, 0.46, 0.12, 0.42);
      expect([-57, -59, -61, -63].map((pitch) => guide(0, -78, { pitch, roll }, tallCard))).toEqual(
        Array(4).fill('下のほうにあります'),
      );
    },
  );

  it('ドラッグで見回しているときは、方角が定まっているので、深く下を見ていても左右を案内する', () => {
    expect(guide(-60, -50, { pitch: -63, shaky: false })).toBe('左のほうにあります');
  });

  // ドラッグでは 80 度までしか見下ろせない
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
      expect(guide(turn, height, { pitch: -40, shaky: false }, wide)).toBe(text);
    },
  );

  describe('案内のとおりに 1 度ずつ動くと、どの持ち方から始めても見える', () => {
    const TURNS: Record<string, number> = {
      右のほうにあります: -1,
      左のほうにあります: 1,
      後ろのほうにあります: 1,
    };
    const follow = (turn: number, height: number, pose: Pose, area: typeof phone) => {
      const camera = hold(pose);
      for (let i = 0; i < 700; i++) {
        const text = guideFrom(camera, turn, height, area);
        if (text === '') return true;
        // 起こす・倒すときは、スマホの左右の軸のまわりに回る
        const turned = TURNS[text];
        if (turned !== undefined)
          camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), turned * DEG);
        else camera.rotateX(text === '上のほうにあります' ? DEG : -DEG);
      }
      return false;
    };
    const AREAS = [
      ['縦持ち', openArea(60 * DEG, 0.46, 0.12, 0.42)],
      ['縦持ちで短いカード', openArea(60 * DEG, 0.46, 0.07, 0.75)],
      // 844×340 の横向きで、長い説明のカードが上の部品の近くまで届く
      ['空いた所の狭い横長', openArea(60 * DEG, 2.48, 0.2, 0.25)],
    ] as const;
    it.each(
      AREAS.flatMap(([name, area]) => [0, 10, -20].map((roll) => [name, roll, area] as const)),
    )('%s・横に %i 度の傾き', (_name, roll, area) => {
      const stuck = [];
      for (const height of [-70, -63, -45, 0, 45]) {
        for (const turn of [0, 21, 40, 100, 170]) {
          for (const pitch of [-105, -89, -62, -18, 10]) {
            if (!follow(turn, height, { pitch, roll }, area)) {
              stuck.push({ height, turn, pitch });
            }
          }
        }
      }
      expect(stuck).toEqual([]);
    });
  });
});
