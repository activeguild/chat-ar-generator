import { describe, expect, it, vi } from 'vitest';
import { createAutoLook } from '../../../runtime/auto-look.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';

type Features = Partial<Ar360Config['features']>;
function make(features: Features = {}): Ar360Config {
  return {
    ...editConfig,
    features: { ...editConfig.features, ...features },
  };
}

describe('自動で見回す設定（ar360-auto-look.md の R1・R6・R7）', () => {
  it('真偽値だけを受け付け、見つけるゲームが ON でも断らない', () => {
    for (const config of [
      make({ autoLook: true }),
      make({ autoLook: false }),
      make({ autoLook: true, findGame: true }),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...make(), features: { ...make().features, autoLook: 'yes' } };
    expect(parseAr360Config(yes)).toEqual({
      ok: false,
      errors: ['features.autoLook: boolean にしてください'],
    });
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    expect(keepOmitted(make({ autoLook: true }), make())).toEqual(make({ autoLook: true }));
    expect(keptNotice(make({ autoLook: true }), make())).toBe(
      'features.autoLook（true）は書かれていなかったので、前の値を残しました。自動で見回すのをやめるときは features.autoLook に false を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    const on = make({ autoLook: true });
    const off = make({ autoLook: false });
    expect(keepOmitted(on, off)).toEqual(off);
    expect(keptNotice(on, off)).toBe('');
    expect(keptNotice(off, make())).toBe('');
    expect(keptNotice(make(), make())).toBe('');
  });

  it('見つけるゲームを ON にした書き出しでは引き継がない', () => {
    const next = make({ findGame: true });
    expect(keepOmitted(make({ autoLook: true }), next)).toEqual(next);
    expect(keptNotice(make({ autoLook: true }), next)).toBe('');
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(make(), make({ autoLook: false }))).toBe(true);
    expect(sameConfig(make(), make({ autoLook: true }))).toBe(false);
  });
});

describe('createAutoLook（R2・R3・R4）', () => {
  const DEG = Math.PI / 180;
  const FRAME = 1 / 50;
  type View = { yaw: number; pitch: number };
  /** seconds の間、1 コマずつ進めた後の向き */
  const wait = (
    look: ReturnType<typeof createAutoLook>,
    view: View,
    seconds: number,
    busy = false,
  ) =>
    Array.from({ length: Math.round(seconds / FRAME) }).reduce<View>(
      (v) => look.step(FRAME, v, busy),
      view,
    );
  const from = { yaw: 170 * DEG, pitch: 0 };

  it('6 秒までは向きを変えず、過ぎると右へ回り始め、2 秒かけて 1 秒 6 度になる', () => {
    const look = createAutoLook(new EventTarget());
    const before = wait(look, from, 5.9);
    expect(before).toEqual(from);
    const eased = wait(look, before, 2.1);
    // 速さを 0 から上げる 2 秒は、同じ速さで回る 2 秒の半分だけ回る
    expect((eased.yaw - from.yaw) / DEG).toBeCloseTo(6, 0);
    const later = wait(look, eased, 10);
    // 180 度をまたいでも、向きは続けて増える
    expect((later.yaw - eased.yaw) / DEG).toBeCloseTo(60, 1);
  });

  it('1 コマに回る角度は、始まりから少しずつ増え、1 秒 6 度を超えない', () => {
    const look = createAutoLook(new EventTarget());
    let view = wait(look, from, 5.9);
    let last = 0;
    let least = 0;
    let most = 0;
    for (let i = 0; i < 200; i++) {
      const next = look.step(FRAME, view, false);
      const speed = (next.yaw - view.yaw) / DEG / FRAME;
      least = Math.min(least, speed - last);
      most = Math.max(most, speed - last);
      last = speed;
      view = next;
    }
    expect(last).toBeCloseTo(6, 5);
    expect(least).toBeGreaterThan(-0.001);
    expect(most).toBeLessThan(0.1);
  });

  it('見上げて・見下ろしていたら、回りながら水平に戻る。待っている間は変えない', () => {
    for (const pitch of [40 * DEG, -70 * DEG]) {
      const look = createAutoLook(new EventTarget());
      const before = wait(look, { yaw: 0, pitch }, 5.9);
      expect(before.pitch).toBe(pitch);
      const after = wait(look, before, 24);
      expect(Math.abs(after.pitch) / DEG).toBeLessThan(2);
      expect(Math.sign(after.pitch)).toBe(Math.sign(pitch));
    }
  });

  it('触るとその場で止まり、6 秒たつと、そのとき向いている所からまた回る', () => {
    for (const type of [
      'pointerdown',
      'pointerup',
      'pointermove',
      'wheel',
      'keydown',
      'keyup',
      'gesturestart',
      'gesturechange',
      'gestureend',
    ]) {
      const target = new EventTarget();
      const look = createAutoLook(target);
      const turned = wait(look, from, 12);
      expect(turned.yaw, type).toBeGreaterThan(from.yaw);
      target.dispatchEvent(new Event(type));
      expect(wait(look, turned, 5.9), type).toEqual(turned);
      target.dispatchEvent(new Event('pointerup'));
      expect(wait(look, turned, 7).yaw, type).toBeGreaterThan(turned.yaw);
    }
  });

  const pointer = (type: string, id: number, init: PointerEventInit = {}) =>
    new PointerEvent(type, { pointerId: id, isPrimary: id === 1, buttons: 1, ...init });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    '押したままの間は回らず、離して（%s）から 6 秒数え直す',
    (release) => {
      const target = new EventTarget();
      const look = createAutoLook(target);
      target.dispatchEvent(pointer('pointerdown', 1));
      target.dispatchEvent(pointer('pointerdown', 2));
      target.dispatchEvent(pointer('pointermove', 1));
      expect(wait(look, from, 12)).toEqual(from);
      target.dispatchEvent(pointer(release, 2));
      expect(wait(look, from, 12)).toEqual(from);
      target.dispatchEvent(pointer(release, 1));
      expect(wait(look, from, 5.9)).toEqual(from);
      expect(wait(look, from, 1).yaw).toBeGreaterThan(from.yaw);
    },
  );

  it('指で押したまま、マウスでクリックしても、指を離すまでは回らない', () => {
    const target = new EventTarget();
    const look = createAutoLook(target);
    const touch = { isPrimary: true, pointerType: 'touch' };
    const mouse = { isPrimary: true, pointerType: 'mouse' };
    target.dispatchEvent(pointer('pointerdown', 2, touch));
    target.dispatchEvent(pointer('pointerdown', 1, mouse));
    target.dispatchEvent(pointer('pointerup', 1, mouse));
    expect(wait(look, from, 12)).toEqual(from);
    target.dispatchEvent(pointer('pointerup', 2, touch));
    expect(wait(look, from, 7).yaw).toBeGreaterThan(from.yaw);
  });

  it('離した知らせが届かない指は、最後の操作から 30 秒であきらめ、また回る', () => {
    const target = new EventTarget();
    const look = createAutoLook(target);
    target.dispatchEvent(pointer('pointerdown', 2, { isPrimary: true, pointerType: 'touch' }));
    expect(wait(look, from, 20)).toEqual(from);
    // 動かしたら、そこから数え直す
    target.dispatchEvent(pointer('pointermove', 2, { isPrimary: true, pointerType: 'touch' }));
    expect(wait(look, from, 35.9)).toEqual(from);
    expect(wait(look, from, 1).yaw).toBeGreaterThan(from.yaw);
  });

  it('30 秒を過ぎても、押したまま動かした指は、また押したままとみなす', () => {
    const target = new EventTarget();
    const look = createAutoLook(target);
    target.dispatchEvent(pointer('pointerdown', 1));
    wait(look, from, 31);
    target.dispatchEvent(pointer('pointermove', 1));
    expect(wait(look, from, 12)).toEqual(from);
    target.dispatchEvent(pointer('pointerup', 1));
    expect(wait(look, from, 7).yaw).toBeGreaterThan(from.yaw);
  });

  it('操作を途中で止めるボタンを押したときも、触ったと数える', () => {
    const button = document.createElement('button');
    button.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.append(button);
    const look = createAutoLook(window);
    const turned = wait(look, from, 12);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(wait(look, turned, 5.9)).toEqual(turned);
    button.remove();
  });

  it('離した知らせが届かなくても、次に触れたとき・ボタンを押さずに動かしたときに、離したとみなす', () => {
    const target = new EventTarget();
    const look = createAutoLook(target);
    target.dispatchEvent(pointer('pointerdown', 2));
    target.dispatchEvent(pointer('pointerdown', 1));
    target.dispatchEvent(pointer('pointerup', 1));
    expect(wait(look, from, 7).yaw).toBeGreaterThan(from.yaw);
    target.dispatchEvent(pointer('pointerdown', 1));
    target.dispatchEvent(pointer('pointermove', 1, { buttons: 0 }));
    expect(wait(look, from, 7).yaw).toBeGreaterThan(from.yaw);
  });

  it('手に取って見ているなど（busy）の間は回らず、終わってから 6 秒数え直す', () => {
    const look = createAutoLook(new EventTarget());
    wait(look, from, 5);
    expect(wait(look, from, 30, true)).toEqual(from);
    expect(wait(look, from, 5.9)).toEqual(from);
    expect(wait(look, from, 1).yaw).toBeGreaterThan(from.yaw);
  });
});

describe('回っている間の合図（scene-tour-auto.md の R1・R2）', () => {
  const FRAME = 1 / 50;
  const view = { yaw: 0, pitch: 0 };
  function start() {
    const target = new EventTarget();
    const onEvery = vi.fn();
    const look = createAutoLook(target, onEvery);
    const wait = (seconds: number, busy = false) => {
      for (let i = 0; i < Math.round(seconds / FRAME); i++) look.step(FRAME, view, busy);
    };
    return { target, onEvery, wait };
  }

  it('回り始めてから 20 秒ごとに知らせる', () => {
    const { onEvery, wait } = start();
    wait(25.9);
    expect(onEvery).not.toHaveBeenCalled();
    wait(0.2);
    expect(onEvery).toHaveBeenCalledTimes(1);
    wait(19.7);
    expect(onEvery).toHaveBeenCalledTimes(1);
    wait(0.3);
    expect(onEvery).toHaveBeenCalledTimes(2);
  });

  it('触る・ほかのことをしている（busy）と、数えていた秒を 0 に戻す', () => {
    const { target, onEvery, wait } = start();
    wait(21);
    target.dispatchEvent(new Event('pointermove'));
    wait(25.9);
    expect(onEvery).not.toHaveBeenCalled();
    wait(0.02, true);
    wait(25.9);
    expect(onEvery).not.toHaveBeenCalled();
    wait(0.2);
    expect(onEvery).toHaveBeenCalledTimes(1);
  });
});
