import { beforeEach, describe, expect, it, vi } from 'vitest';
import { followFingers } from '../../../runtime/hand-fingers.js';

type Point = { x: number; y: number };
/** 2 本の指で触れたときの、大きさと位置 */
const LENS = { zoom: 2, x: 0, y: 0 };

/** 200 × 400 px の画面の (100, 50) に置いた canvas */
function setup({ holding = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.setPointerCapture = vi.fn();
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 200, height: 400 }) as DOMRect;
  document.body.append(canvas);
  const hand = {
    holding,
    isHolding: () => hand.holding,
    turn: vi.fn(),
    lens: () => LENS,
    zoom: vi.fn<(scale: number, from: Point, to?: Point, lens?: object) => void>(),
  };
  const drags: boolean[] = [];
  followFingers(canvas, hand, { dragPx: 10, onDrag: (d: boolean) => drags.push(d) });
  // 端末と同じく、ほかに触れている指が無いときの 1 本目を isPrimary にする
  const touching = new Set<number>();
  const send = (type: string, pointerId: number, clientX = 0, clientY = 0) => {
    const isPrimary = touching.size === 0 || [...touching][0] === pointerId;
    if (type === 'pointerdown') touching.add(pointerId);
    else if (type !== 'pointermove') touching.delete(pointerId);
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId, pointerType: 'touch', isPrimary, clientX, clientY }),
    );
  };
  /** 離した知らせが届かないまま、端末の上では指が離れる */
  const loseFingers = () => touching.clear();
  const wheel = (init: WheelEventInit) => {
    const event = new WheelEvent('wheel', { cancelable: true, ...init });
    canvas.dispatchEvent(event);
    return event;
  };
  const gesture = (type: string, init: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), init);
    canvas.dispatchEvent(event);
    return event;
  };
  return { canvas, hand, drags, send, loseFingers, wheel, gesture };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('followFingers（手に取った物を指で動かす。part-pick-up.md の R3・part-pick-up-zoom.md）', () => {
  it('1 本の指でなぞると、動いた分だけ回す。10 px を超えたら、なぞったと知らせる', () => {
    const { canvas, hand, drags, send } = setup();
    send('pointerdown', 1, 150, 150);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1);
    send('pointermove', 1, 156, 158);
    expect(hand.turn).toHaveBeenLastCalledWith(6, 8);
    expect(drags).toEqual([false]);
    send('pointermove', 1, 157, 158);
    expect(hand.turn).toHaveBeenLastCalledWith(1, 0);
    expect(drags).toEqual([false, true]);
    send('pointerup', 1);
    send('pointermove', 1, 300, 300);
    expect(hand.turn).toHaveBeenCalledTimes(2);
    expect(hand.zoom).not.toHaveBeenCalled();
  });

  it('2 本の指の間が広がった分だけ、指の間を中心に大きくする（R1・R2）', () => {
    const { hand, drags, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    expect(drags).toEqual([false, true]);
    send('pointermove', 2, 350, 250);
    // 間は 100 → 200 px。真ん中は canvas の中央 → 50 px 右（画面の幅の半分が 1）
    expect(hand.zoom).toHaveBeenLastCalledWith(2, { x: 0, y: 0 }, { x: 0.5, y: 0 }, LENS);
    send('pointermove', 1, 150, 450);
    const [scale, from, to] = hand.zoom.mock.lastCall as [number, Point, Point];
    // 前の動きからではなく、触れたときからの比
    expect(scale).toBeCloseTo(2 * Math.SQRT2, 5);
    expect(from).toEqual({ x: 0, y: 0 });
    expect(to).toEqual({ x: 0.5, y: -0.5 });
    expect(hand.turn).not.toHaveBeenCalled();
  });

  it('2 本の指が同じ所にあっても、倍率は数のまま（R1）', () => {
    const { hand, send } = setup();
    send('pointerdown', 1, 200, 200);
    send('pointerdown', 2, 200, 200);
    send('pointermove', 2, 200, 201);
    send('pointermove', 2, 200, 200);
    for (const [scale] of hand.zoom.mock.calls) expect(scale).toBe(1);
    expect(hand.zoom).toHaveBeenCalledTimes(2);
  });

  it('2 本にした後は、すべての指を離すまで回さない。次に触れたら、押したかを見直す（R5）', () => {
    const { hand, drags, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    send('pointerup', 1);
    send('pointermove', 2, 290, 290);
    expect(hand.turn).not.toHaveBeenCalled();
    expect(hand.zoom).not.toHaveBeenCalled();
    send('pointerdown', 3, 150, 250);
    send('pointermove', 3, 160, 250);
    expect(hand.zoom).toHaveBeenCalledTimes(1);
    send('pointerup', 2);
    send('pointercancel', 3);
    send('pointerdown', 4, 150, 250);
    expect(drags.at(-1)).toBe(false);
    send('pointermove', 4, 155, 250);
    expect(hand.turn).toHaveBeenLastCalledWith(5, 0);
  });

  it('3 本目の指は数えない', () => {
    const { hand, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    send('pointerdown', 3, 250, 350);
    send('pointermove', 3, 290, 390);
    expect(hand.zoom).toHaveBeenLastCalledWith(1, { x: 0, y: 0 }, { x: 0, y: 0 }, LENS);
  });

  it('端末が操作を取り上げて lostpointercapture だけが届いても、次の 1 本で回せる', () => {
    const { hand, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('lostpointercapture', 1);
    send('pointerdown', 2, 150, 250);
    send('pointermove', 2, 170, 250);
    expect(hand.turn).toHaveBeenCalledWith(20, 0);
  });

  it('離した知らせがどれも届かなくても、次の 1 本で回せて、押せば戻せる', () => {
    const { hand, drags, send, loseFingers } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    loseFingers();
    send('pointerdown', 3, 150, 250);
    expect(drags.at(-1)).toBe(false);
    send('pointermove', 3, 155, 250);
    expect(hand.turn).toHaveBeenLastCalledWith(5, 0);
    expect(hand.zoom).not.toHaveBeenCalled();
  });

  it('指で触れている間にマウスで押しても、指の記録は残り、押したことにしない（R5）', () => {
    const { canvas, hand, drags, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 9, pointerType: 'mouse', isPrimary: true }),
    );
    expect(drags).toEqual([false, true, true]);
    send('pointermove', 2, 350, 250);
    expect(hand.zoom).toHaveBeenLastCalledWith(2, { x: 0, y: 0 }, { x: 0.5, y: 0 }, LENS);
  });

  it('2 本の指で触れたままホイールを回したら、そこから数え直す（R3）', () => {
    const { hand, send, wheel } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    send('pointermove', 2, 350, 250);
    const after = { zoom: 3, x: 0.1, y: 0 };
    hand.lens = () => after;
    wheel({ deltaY: -100 });
    send('pointermove', 2, 350, 250);
    expect(hand.zoom).toHaveBeenLastCalledWith(1, { x: 0.5, y: 0 }, { x: 0.5, y: 0 }, after);
  });

  it('2 本の指で触れている間に Esc で戻しても、次に触れたら押したことにできる（R5）', () => {
    const { hand, drags, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    hand.holding = false;
    send('pointerup', 1);
    send('pointerup', 2);
    send('pointerdown', 3, 150, 250);
    expect(drags.at(-1)).toBe(false);
  });

  it('指で触れたまま Esc で戻し、マウスで手に取り直したら、前の指は数えない（R5）', () => {
    const { canvas, hand, drags, send } = setup();
    send('pointerdown', 1, 150, 250);
    send('pointerdown', 2, 250, 250);
    hand.holding = false;
    const mouse = { pointerId: 9, pointerType: 'mouse', isPrimary: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', mouse));
    expect(drags.at(-1)).toBe(false);
    hand.holding = true;
    canvas.dispatchEvent(new PointerEvent('pointerup', mouse));
    send('pointermove', 2, 350, 250);
    expect(hand.zoom).not.toHaveBeenCalled();
    expect(hand.turn).not.toHaveBeenCalled();
  });

  it('手に取っていないときは何もせず、前の「なぞった」だけを消す（R5・R6）', () => {
    const { canvas, hand, drags, send, wheel, gesture } = setup({ holding: false });
    send('pointerdown', 1, 150, 250);
    send('pointermove', 1, 190, 250);
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(drags).toEqual([false]);
    expect(wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      expect(gesture(type, { scale: 2 }).defaultPrevented).toBe(false);
    }
    expect(hand.turn).not.toHaveBeenCalled();
    expect(hand.zoom).not.toHaveBeenCalled();
  });

  it.each([
    ['ピクセル', { deltaY: -100 }, Math.exp(0.2)],
    ['行', { deltaY: 3, deltaMode: 1 }, Math.exp(-0.096)],
    ['ページ', { deltaY: 1, deltaMode: 2 }, Math.exp(-0.8)],
    ['トラックパッドのピンチ', { deltaY: -10, ctrlKey: true }, Math.exp(0.1)],
  ])('ホイール（%s）で、カーソルの所を中心に大きさを変える（R3）', (_, init, scale) => {
    const { hand, wheel } = setup();
    const event = wheel({ clientX: 150, clientY: 150, ...init });
    expect(event.defaultPrevented).toBe(true);
    const [by, at] = hand.zoom.mock.lastCall as [number, Point];
    expect(by).toBeCloseTo(scale, 5);
    expect(at).toEqual({ x: -0.5, y: 0.5 });
  });

  it('Mac の Safari のトラックパッドのピンチで、ページではなく物を大きくする（R3）', () => {
    const { hand, gesture, send } = setup();
    const at = { clientX: 200, clientY: 250 };
    expect(gesture('gesturestart', { scale: 1, ...at }).defaultPrevented).toBe(true);
    expect(gesture('gesturechange', { scale: 1.5, ...at }).defaultPrevented).toBe(true);
    expect(hand.zoom).toHaveBeenLastCalledWith(1.5, { x: 0, y: 0 });
    gesture('gesturechange', { scale: 3, ...at });
    expect(hand.zoom).toHaveBeenLastCalledWith(2, { x: 0, y: 0 });
    gesture('gesturechange', { scale: 0, ...at });
    expect(gesture('gestureend').defaultPrevented).toBe(true);
    expect(hand.zoom).toHaveBeenCalledTimes(2);
    // iPhone は 2 本の指の pointer と gesture の両方が届くので、二重に数えない
    send('pointerdown', 1, 150, 250);
    gesture('gesturestart', { scale: 1, ...at });
    gesture('gesturechange', { scale: 2, ...at });
    expect(hand.zoom).toHaveBeenCalledTimes(2);
  });
});
