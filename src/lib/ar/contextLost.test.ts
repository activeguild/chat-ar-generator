import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContextGuard } from '../../../runtime/context-lost.js';

const reload = vi.fn();
let gl: HTMLCanvasElement;
let xr: HTMLCanvasElement;
let visibility: DocumentVisibilityState;
const boxes = () => [...document.querySelectorAll('.context-lost')];
const closeButton = () =>
  [...(boxes()[0]?.querySelectorAll('button') ?? [])].at(-1) as HTMLButtonElement;
const lose = (canvas = gl) => canvas.dispatchEvent(new Event('webglcontextlost'));
const restore = (canvas = gl) => canvas.dispatchEvent(new Event('webglcontextrestored'));
const turn = (next: DocumentVisibilityState) => {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
};

function guard() {
  const { watch } = createContextGuard({ reload });
  watch(gl);
  watch(xr, { heals: false });
}

beforeEach(() => {
  vi.useFakeTimers();
  reload.mockReset();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  gl = document.createElement('canvas');
  xr = document.createElement('canvas');
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('3D の描画が打ち切られたときの案内（ar-context-lost.md）', () => {
  it('3 秒たっても戻らなければ、理由と「開き直す」を出す', () => {
    guard();
    lose();
    vi.advanceTimersByTime(2999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]).toHaveAttribute('role', 'alert');
    expect(boxes()[0]?.querySelector('p')?.textContent).toBe(
      '3D の画面が止まりました。開き直すと、もう一度はじめから体験できます',
    );
    const button = boxes()[0]?.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toBe('開き直す');
    vi.advanceTimersByTime(600);
    expect(reload).not.toHaveBeenCalled();
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('出た直後の 0.6 秒は、別のボタンを押そうとした指とみなし、どちらのボタンも効かない', () => {
    guard();
    lose();
    vi.advanceTimersByTime(3000 + 599);
    for (const button of boxes()[0]?.querySelectorAll('button') ?? []) button.click();
    expect(reload).not.toHaveBeenCalled();
    expect(boxes()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    boxes()[0]?.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('「閉じる」の後の 0.6 秒は、続けて押した 2 回目を下のボタンに届けない', () => {
    const under = vi.fn();
    const below = document.createElement('button');
    below.addEventListener('click', under);
    document.body.append(below);
    guard();
    lose();
    vi.advanceTimersByTime(4000);
    closeButton().click();
    vi.advanceTimersByTime(599);
    below.click();
    expect(under).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    below.click();
    expect(under).toHaveBeenCalledTimes(1);
  });

  it('閉じた後でも、カメラの映像が戻らないまま 3D がまた打ち切られたら出す', () => {
    guard();
    lose(xr);
    lose();
    vi.advanceTimersByTime(4000);
    closeButton().click();
    restore();
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(0);
    lose();
    vi.advanceTimersByTime(3000);
    expect(boxes()).toHaveLength(1);
  });

  it('3D が止まって閉じた後に、カメラの映像も打ち切られたら出す', () => {
    guard();
    lose();
    vi.advanceTimersByTime(4000);
    closeButton().click();
    lose(xr);
    vi.advanceTimersByTime(3000);
    expect(boxes()).toHaveLength(1);
  });

  it('3 秒より前に戻れば何も出さない', () => {
    guard();
    lose();
    vi.advanceTimersByTime(2999);
    restore();
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(0);
  });

  it('出した後に戻れば消し、また打ち切られたら 3 秒後に出す', () => {
    guard();
    lose();
    vi.advanceTimersByTime(5000);
    restore();
    expect(boxes()).toHaveLength(0);
    lose();
    vi.advanceTimersByTime(2999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(boxes()).toHaveLength(1);
  });

  it('隠れている間は数えず、見えてから 3 秒を数え直す', () => {
    guard();
    turn('hidden');
    lose();
    vi.advanceTimersByTime(10_000);
    turn('visible');
    vi.advanceTimersByTime(1000);
    turn('hidden');
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(0);
    turn('visible');
    vi.advanceTimersByTime(2999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(boxes()).toHaveLength(1);
    // 出した案内は、隠れて戻っても 1 つのまま残る
    turn('hidden');
    turn('visible');
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(1);
  });

  it('続けて両方が打ち切られても 1 つだけ出し、カメラの映像が戻らない限り、3D が戻っても消さない', () => {
    guard();
    lose();
    vi.advanceTimersByTime(1000);
    lose(xr);
    vi.advanceTimersByTime(2000);
    expect(boxes()).toHaveLength(1);
    restore();
    restore(xr);
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(1);
  });

  it('カメラの映像だけが打ち切られたときも出し、出ている間に 3D が打ち切られても 1 つのまま', () => {
    guard();
    lose(xr);
    vi.advanceTimersByTime(2999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(boxes()).toHaveLength(1);
    lose();
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(1);
  });

  it('見えて 2 秒で隠すと、次に見えてから 3 秒を数え直す', () => {
    guard();
    lose();
    vi.advanceTimersByTime(2000);
    turn('hidden');
    turn('visible');
    vi.advanceTimersByTime(2999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(boxes()).toHaveLength(1);
  });

  it('「閉じる」で消え、次に打ち切られるまでは出し直さない', () => {
    guard();
    lose();
    vi.advanceTimersByTime(4000);
    expect(closeButton().textContent).toBe('閉じる');
    closeButton().click();
    expect(boxes()).toHaveLength(0);
    turn('hidden');
    turn('visible');
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();
    restore();
    lose();
    vi.advanceTimersByTime(3000);
    expect(boxes()).toHaveLength(1);
  });

  it('打ち切られていないときは、隠れて戻っても何も出さない', () => {
    guard();
    turn('hidden');
    turn('visible');
    vi.advanceTimersByTime(10_000);
    expect(boxes()).toHaveLength(0);
  });

  it('「開き直す」は、既定ではページを読み込み直す', () => {
    const location = { reload: vi.fn() };
    vi.stubGlobal('window', { location });
    createContextGuard().watch(gl);
    lose();
    vi.advanceTimersByTime(4000);
    boxes()[0]?.querySelector('button')?.click();
    expect(location.reload).toHaveBeenCalledTimes(1);
  });
});
