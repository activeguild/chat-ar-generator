import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startScratch } from '../../../runtime/scratch.js';
import { createScratchGrid } from '../../../runtime/scratch-surface.js';

const resized = vi.fn();
const context = {
  setTransform: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  fillRect: vi.fn(),
  fillText: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  globalCompositeOperation: '',
  font: '',
};
let size = { width: 260, height: 72 };
let observed: (() => void) | null = null;
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const isCovered = () => {
  const covered = !$('doneCover').classList.contains('gone');
  // 面・「こすらずに見る」・下のコードの触れなさは、いつも一緒に替わる
  expect($('doneReveal').hidden).toBe(!covered);
  expect($('box').hasAttribute('inert')).toBe(covered);
  return covered;
};
const point = (type: string, x: number, y: number, init: PointerEventInit = {}) => {
  const event = new PointerEvent(type, {
    clientX: x + 30,
    clientY: y + 200,
    pointerId: 1,
    isPrimary: true,
    cancelable: true,
    bubbles: true,
    ...init,
  });
  $('doneCover').dispatchEvent(event);
  return event;
};
const swipe = (y: number, from = 0, to = size.width) => {
  point('pointerdown', from, y);
  point('pointermove', to, y);
  point('pointerup', to, y);
};

beforeEach(() => {
  document.body.innerHTML =
    '<div><div id="box"><strong id="doneCode">AKI-2026</strong><button id="doneCopy" type="button">コピー</button></div><canvas id="doneCover"></canvas></div><button id="doneReveal" type="button">こすらずに見る</button>';
  size = { width: 260, height: 72 };
  observed = null;
  resized.mockReset();
  for (const value of Object.values(context)) if (vi.isMockFunction(value)) value.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.height);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 30, top: 200, ...size }) as DOMRect,
  );
  // jsdom には無い
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observed = callback;
      }
      observe() {}
    },
  );
});
afterEach(() => {
  document.body.innerHTML = '';
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'setPointerCapture');
  vi.unstubAllGlobals();
});

describe('createScratchGrid（こすった広さ。docs/specs/find-game-scratch-code.md の R4）', () => {
  it('なぞった帯の広さの割合を返し、同じ所を何度なぞっても増えない', () => {
    const rub = createScratchGrid(240, 72, 14, 8);
    // 高さ 72 のうち、中央の 3 段（8px ずつの 9 段のうち）
    expect(rub(0, 36, 240, 36)).toBeCloseTo(1 / 3, 5);
    expect(rub(0, 36, 240, 36)).toBeCloseTo(1 / 3, 5);
    expect(rub(0, 8, 240, 8)).toBeCloseTo(6 / 9, 5);
    expect(rub(0, 64, 240, 64)).toBe(1);
  });

  it('動かさずに押した 1 点だけでも、その周りを数える', () => {
    const ratio = createScratchGrid(240, 72, 14, 8)(120, 36, 120, 36);
    expect(ratio).toBeGreaterThan(0);
    expect(ratio).toBeLessThan(0.1);
  });

  it('速く斜めに動かしても、間が抜けない', () => {
    const slow = createScratchGrid(240, 72, 14, 8);
    let ratio = 0;
    for (let i = 0; i < 24; i++) ratio = slow(i * 10, i * 3, (i + 1) * 10, (i + 1) * 3);
    expect(createScratchGrid(240, 72, 14, 8)(0, 0, 240, 72)).toBeCloseTo(ratio, 5);
  });
});

describe('startScratch（コードを隠す銀色の面。同）', () => {
  it('面の無いカードでは何もしない（R1）', () => {
    document.body.innerHTML = '';
    const scratch = startScratch(resized);
    scratch.lay();
    scratch.cover();
    expect(resized).not.toHaveBeenCalled();
  });

  it('カードが出たら枠の全体に面を敷き、文を出す。下のコードは触れない（R2・R6）', () => {
    const scratch = startScratch(resized);
    expect(isCovered()).toBe(true);
    // 閉じている間は大きさが無いので、まだ描かない
    size = { width: 0, height: 0 };
    scratch.lay();
    expect(context.fillRect).not.toHaveBeenCalled();
    size = { width: 260, height: 72 };
    scratch.lay();
    const canvas = $('doneCover') as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([520, 144]);
    expect(context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
    expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(0, 0, 260, 72);
    expect(context.fillText).toHaveBeenCalledExactlyOnceWith('ここを指でこすってください', 130, 36);
    expect(context.font).toContain('16px');
  });

  it('狭い枠では、文が 1 行に収まる大きさにする（R2）', () => {
    size = { width: 184, height: 96 };
    startScratch(resized).lay();
    const px = Number(/([\d.]+)px/.exec(context.font)?.[1]);
    expect(px * 13).toBeLessThanOrEqual(184 - 24);
    expect(px).toBeGreaterThanOrEqual(12);
  });

  it('なぞった所だけを消し、半分に届くまでは残す（R3・R4）', () => {
    startScratch(resized).lay();
    const down = point('pointerdown', 10, 36);
    // 文字を選ぶ動きを始めさせない
    expect(down.defaultPrevented).toBe(true);
    expect($('doneCover').setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    point('pointermove', 60, 40);
    expect(context.globalCompositeOperation).toBe('destination-out');
    expect(context.moveTo).toHaveBeenLastCalledWith(10, 36);
    expect(context.lineTo).toHaveBeenLastCalledWith(60, 40);
    point('pointerup', 60, 40);
    const strokes = context.stroke.mock.calls.length;
    // 離した後に動かしただけでは消えない
    point('pointermove', 200, 40);
    expect(context.stroke).toHaveBeenCalledTimes(strokes);
    for (let i = 0; i < 5; i++) swipe(36);
    expect(isCovered()).toBe(true);
    expect(resized).not.toHaveBeenCalled();
  });

  it('動かさずに押しただけでも、数えた分は見た目も消える（R3）', () => {
    startScratch(resized).lay();
    point('pointerdown', 40, 36);
    // 長さ 0 の線は、canvas に何も描かれない
    const [from] = context.moveTo.mock.lastCall as unknown as [number];
    const [to] = context.lineTo.mock.lastCall as unknown as [number];
    expect(from).not.toBe(to);
    expect(Math.abs(from - to)).toBeLessThan(0.1);
  });

  it('半分以上こすると残りも消え、カードを収め直す。その後はなぞっても何もしない（R4）', () => {
    startScratch(resized).lay();
    swipe(20);
    expect(isCovered()).toBe(true);
    swipe(52);
    expect(isCovered()).toBe(false);
    expect(resized).toHaveBeenCalledTimes(1);
    swipe(36);
    expect(resized).toHaveBeenCalledTimes(1);
    // こすった人のフォーカスは動かさない
    expect(document.activeElement).toBe(document.body);
  });

  it('2 本目の指・右ボタンでは消えず、途中で取り消されたら続きを消さない（R3）', () => {
    startScratch(resized).lay();
    point('pointerdown', 10, 10, { isPrimary: false, pointerId: 2 });
    point('pointerdown', 10, 10, { button: 2 });
    point('pointermove', 90, 10);
    expect(context.stroke).not.toHaveBeenCalled();
    point('pointerdown', 10, 10);
    point('pointermove', 90, 60, { isPrimary: false, pointerId: 2 });
    expect(context.stroke).toHaveBeenCalledTimes(1);
    point('pointercancel', 10, 10);
    point('pointermove', 90, 10);
    expect(context.stroke).toHaveBeenCalledTimes(1);
  });

  it('こすっている途中に 2 本目の指が触れて離れても、1 本目の続きが消える（R3）', () => {
    startScratch(resized).lay();
    point('pointerdown', 10, 10);
    for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
      point(type, 200, 60, { isPrimary: false, pointerId: 2 });
    }
    point('pointermove', 90, 10);
    expect(context.moveTo).toHaveBeenLastCalledWith(10, 10);
    expect(context.lineTo).toHaveBeenLastCalledWith(90, 10);
  });

  it('カードが広がる動きの途中でも、指の下を消す（R3）', () => {
    startScratch(resized).lay();
    vi.mocked(HTMLCanvasElement.prototype.getBoundingClientRect).mockReturnValue({
      left: 30,
      top: 200,
      width: 130,
      height: 36,
    } as DOMRect);
    point('pointerdown', 65, 18);
    expect(context.lineTo).toHaveBeenLastCalledWith(130, 36);
  });

  it('こすっている途中でカードが閉じても、全部こすったことにしない（決定 9）', () => {
    const scratch = startScratch(resized);
    scratch.lay();
    point('pointerdown', 10, 10);
    const strokes = context.stroke.mock.calls.length;
    size = { width: 0, height: 0 };
    observed?.();
    point('pointermove', 90, 10);
    expect(isCovered()).toBe(true);
    // カードに戻った後、離し忘れた指の続きも引かない
    size = { width: 260, height: 72 };
    scratch.lay();
    point('pointermove', 90, 10);
    expect(context.stroke).toHaveBeenCalledTimes(strokes);
  });

  it('こすっている途中で大きさが変わったら、新しい面に前の位置からの線を引かない（R8）', () => {
    startScratch(resized).lay();
    point('pointerdown', 10, 10);
    size = { width: 300, height: 72 };
    observed?.();
    const strokes = context.stroke.mock.calls.length;
    point('pointermove', 200, 60);
    expect(context.stroke).toHaveBeenCalledTimes(strokes);
  });

  it('ちょうど半分で全部出し、その手前では残す（R4）', () => {
    // 高さ 48 は 8px ずつの 6 段。y=12 の帯は上の 3 段
    size = { width: 80, height: 48 };
    startScratch(resized).lay();
    swipe(12, 0, 60);
    expect(isCovered()).toBe(true);
    swipe(12, 60, 80);
    expect(isCovered()).toBe(false);
  });

  it('「こすらずに見る」で全部見え、そのボタンのフォーカスは「コピー」へ移る（R5）', () => {
    startScratch(resized).lay();
    $('doneReveal').focus();
    $('doneReveal').click();
    expect(isCovered()).toBe(false);
    expect(document.activeElement).toBe($('doneCopy'));
    expect(resized).toHaveBeenCalledTimes(1);
  });

  it('このページを操作していなければ、フォーカスを奪わない（R5）', () => {
    startScratch(resized).lay();
    $('doneReveal').click();
    expect(document.activeElement).toBe(document.body);
  });

  it('同じ大きさで出直したらこすった分を残し、大きさが変わったら敷き直す（R7・R8）', () => {
    const scratch = startScratch(resized);
    scratch.lay();
    swipe(20);
    scratch.lay();
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    size = { width: 300, height: 72 };
    observed?.();
    expect(context.fillRect).toHaveBeenCalledTimes(2);
    expect(context.globalCompositeOperation).toBe('destination-out');
    // 前の分は数えない
    swipe(52);
    expect(isCovered()).toBe(true);
  });

  it('出した後は、大きさが変わっても隠し直さず、遊び直すとまた隠す（R7・R8）', () => {
    const scratch = startScratch(resized);
    scratch.lay();
    $('doneReveal').click();
    size = { width: 300, height: 72 };
    observed?.();
    scratch.lay();
    expect(isCovered()).toBe(false);
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    scratch.cover();
    expect(isCovered()).toBe(true);
    scratch.lay();
    expect(context.fillRect).toHaveBeenCalledTimes(2);
  });

  it('ブラウザが描いた物を捨てて作り直したら、面を敷き直す。出した後は敷かない（R2・R8）', () => {
    startScratch(resized).lay();
    swipe(20);
    $('doneCover').dispatchEvent(new Event('contextrestored'));
    expect(context.fillRect).toHaveBeenCalledTimes(2);
    // 前にこすった分は数えない
    swipe(52);
    expect(isCovered()).toBe(true);
    $('doneReveal').click();
    $('doneCover').dispatchEvent(new Event('contextrestored'));
    expect(context.fillRect).toHaveBeenCalledTimes(2);
    expect(isCovered()).toBe(false);
  });

  it('描けない端末では、始めから見せ、遊び直しても隠さない（R9）', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    vi.stubGlobal('ResizeObserver', undefined);
    const scratch = startScratch(resized);
    expect(isCovered()).toBe(false);
    scratch.cover();
    scratch.lay();
    expect(isCovered()).toBe(false);
  });

  it('大きさの変化を見られない端末でも、出したときに敷く（R2）', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    startScratch(resized).lay();
    expect(context.fillRect).toHaveBeenCalledTimes(1);
  });
});
