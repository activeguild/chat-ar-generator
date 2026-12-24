// @vitest-environment node
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lookTo, openArea, wayTo } from '../../../runtime/ar360.js';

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
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const place = at(turn, Math.cos(height * DEG) * 3, Math.sin(height * DEG) * 3);
    return wayTo(place, { forward, up }, area, shaky);
  };
  const guide = (turn: number, height: number, pose: Pose, area = phone) =>
    guideFrom(hold(pose), turn, height, area, pose.shaky);

  it.each([
    ['中央', { x: 0, y: 0, z: -2 }],
    ['右上の端', { x: 0.53, y: 0.99, z: -2 }],
    ['下の端', { x: 0, y: -0.11, z: -2 }],
  ])('見える所（%s）にあれば、何も出さない', (_name, place) => {
    const pose = { forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
    expect(wayTo(place, pose, phone, true)).toBe('');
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

  it.each([45, 90, -90, 100])(
    '画面の回転を止めて横倒し（%i 度）に持っているときは、文も横倒しなので案内しない',
    (roll) => {
      for (const pitch of [-40, -10, 40]) expect(guide(100, 0, { pitch, roll })).toBeNull();
    },
  );
  it.each([
    [100, '右のほうにあります'],
    [30, '右のほうにあります'],
    [-100, '左のほうにあります'],
    [180, '後ろのほうにあります'],
  ])(
    'ドラッグでほぼ真上（80 度）を見ていても、方角の差 %i 度の物の左右は入れ替わらない',
    (turn, text) => {
      const tallCard = openArea(60 * DEG, 0.46, 0.12, 0.42);
      expect(guide(turn, 0, { pitch: 80, shaky: false }, tallCard)).toBe(text);
    },
  );

  it('ドラッグで見下ろせる上限まで回っても見えない物は、どの方角にあっても「下」と案内する', () => {
    const phoneArea = openArea(60 * DEG, 0.46, 0.12, 0.42);
    const texts = Array.from({ length: 720 }, (_, i) => {
      const place = at(i / 2, Math.cos(76 * DEG), -Math.sin(76 * DEG));
      const { yaw, pitch } = lookTo(place, 0, phoneArea.raise);
      const camera = new THREE.PerspectiveCamera();
      camera.quaternion.setFromEuler(new THREE.Euler(pitch, -yaw, 0, 'YXZ'));
      return guideFrom(camera, i / 2, -76, phoneArea, false);
    });
    expect([...new Set(texts)]).toEqual(['下のほうにあります']);
  });

  // ドラッグでは 80 度までしか見下ろせない
  it.each([
    [180, -76, '後ろのほうにあります'],
    [100, -76, '右のほうにあります'],
    [0, -76, '下のほうにあります'],
    [180, -89, '後ろのほうにあります'],
    [2, -89, '下のほうにあります'],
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
        if (text === null) return false;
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
    // 2 本の指で広げると、画角は 30 度まで狭くなる
    it.each([45, 30])('縦持ちで、画角 %i 度まで拡大していても見える', (fov) => {
      const zoomed = openArea(fov * DEG, 0.46, 0.07, 0.6);
      const stuck = [];
      for (const height of [-63, -60, -55, 0, 45]) {
        for (const turn of [0, 18, 40, 100, 170]) {
          for (const pitch of [-105, -85, -62, -18, 10]) {
            if (!follow(turn, height, { pitch }, zoomed)) stuck.push({ height, turn, pitch });
          }
        }
      }
      expect(stuck).toEqual([]);
    });

    it.each(
      AREAS.flatMap(([name, area]) => [0, 10, -20, 25].map((roll) => [name, roll, area] as const)),
    )('%s・横に %i 度の傾き', (_name, roll, area) => {
      const stuck = [];
      for (const height of [-70, -63, -55, -47, 0, 45]) {
        for (const turn of [0, 21, 40, 78, 100, 170]) {
          for (const pitch of [-150, -105, -89, -70, -62, -18, 10, 130]) {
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
