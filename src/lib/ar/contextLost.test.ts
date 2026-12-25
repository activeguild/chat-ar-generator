import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContextGuard } from '../../../runtime/context-lost.js';

const reload = vi.fn();
let gl: HTMLCanvasElement;
let xr: HTMLCanvasElement;
let visibility: DocumentVisibilityState;
const boxes = () => [...document.querySelectorAll('.context-lost')];
// 板は 0.6 秒の後、画面をもう 1 回描いてから外れる
const FRAMES = 40;
const slowFrames = () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
  return (ms: number) => {
    vi.advanceTimersByTime(ms);
    frames.shift()?.(0);
  };
};
const shields = () => [...document.querySelectorAll('.context-lost-shield')];
const closeButton = () =>
  boxes()[0]?.querySelector('button[aria-label="閉じる"]') as HTMLButtonElement;
const reloadButton = () => boxes()[0]?.querySelector('.btn-main') as HTMLButtonElement;
const lose = (canvas = gl) => canvas.dispatchEvent(new Event('webglcontextlost'));
const restore = (canvas = gl) => canvas.dispatchEvent(new Event('webglcontextrestored'));
const point = (type: string, pointerId: number, isPrimary = false, target: EventTarget = gl) =>
  target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { pointerId, isPrimary }));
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
  document.body.append(gl);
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
    expect(boxes()[0]?.querySelector('h2')?.textContent).toBe('3D の画面が止まりました');
    expect(boxes()[0]?.querySelector('p')?.textContent).toBe(
      '開き直すと、もう一度はじめから体験できます。',
    );
    const button = reloadButton();
    expect(button.textContent).toBe('開き直す');
    vi.advanceTimersByTime(600);
    expect(reload).not.toHaveBeenCalled();
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('案内が出た直後・閉じた直後・自然に消えた直後の 0.6 秒は、見えない板で画面を覆う', () => {
    guard();
    const expectShielded = () => {
      expect(shields()).toHaveLength(1);
      vi.advanceTimersByTime(599);
      expect(shields()).toHaveLength(1);
      vi.advanceTimersByTime(1 + FRAMES);
      expect(shields()).toHaveLength(0);
    };
    lose();
    vi.advanceTimersByTime(2999);
    expect(shields()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expectShielded();
    closeButton().click();
    expectShielded();
    restore();
    expect(shields()).toHaveLength(0);
    lose();
    vi.advanceTimersByTime(3600 + FRAMES);
    restore();
    expect(boxes()).toHaveLength(0);
    expectShielded();
  });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    '板より前から触れていた指も、板の上で押した指も、すべて離して（%s）0.6 秒たつまで外さない',
    (type) => {
      guard();
      point('pointerdown', 1);
      lose();
      vi.advanceTimersByTime(3100);
      point('pointerdown', 2);
      vi.advanceTimersByTime(2000);
      point(type, 1);
      vi.advanceTimersByTime(1000);
      expect(shields()).toHaveLength(1);
      point(type, 2);
      vi.advanceTimersByTime(599);
      expect(shields()).toHaveLength(1);
      vi.advanceTimersByTime(1 + FRAMES);
      expect(shields()).toHaveLength(0);
    },
  );

  it('押している案内のボタンが消えたときの lostpointercapture（document に届く）は、離したとみなさない', () => {
    guard();
    lose();
    vi.advanceTimersByTime(4000);
    point('pointerdown', 1);
    restore();
    point('lostpointercapture', 1, false, document);
    vi.advanceTimersByTime(2000);
    expect(shields()).toHaveLength(1);
    point('pointerup', 1);
    vi.advanceTimersByTime(600 + FRAMES);
    expect(shields()).toHaveLength(0);
  });

  it('離した知らせが届かない指があっても、5 秒で板を外す', () => {
    guard();
    point('pointerdown', 1);
    lose();
    vi.advanceTimersByTime(3000 + 4999);
    expect(shields()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(shields()).toHaveLength(0);
  });

  it('閉じて出直した板の 5 秒は、出直したときから数える', () => {
    guard();
    lose();
    vi.advanceTimersByTime(3500);
    point('pointerdown', 1);
    vi.advanceTimersByTime(3500);
    restore();
    vi.advanceTimersByTime(4999);
    expect(shields()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(shields()).toHaveLength(0);
  });

  it('0.6 秒のうちに触れた指の知らせが、処理が重くて板を外すタイマーより後に届いても、板で受ける', () => {
    guard();
    lose();
    vi.advanceTimersByTime(3600);
    point('pointerdown', 1);
    vi.advanceTimersByTime(1000);
    expect(shields()).toHaveLength(1);
    point('pointerup', 1);
    vi.advanceTimersByTime(600 + FRAMES);
    expect(shields()).toHaveLength(0);
  });

  it('途中で画面の処理が詰まったら（描く間隔が 0.2 秒を超える）、詰まりが解けてから 0.6 秒を数え直す', () => {
    guard();
    lose();
    vi.advanceTimersByTime(3300);
    const now = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => now() + 900);
    vi.advanceTimersByTime(599);
    expect(shields()).toHaveLength(1);
    vi.advanceTimersByTime(1 + FRAMES);
    expect(shields()).toHaveLength(0);
  });

  it('いつも描くのが遅い端末（1 コマ 250ms）では、数え直しは 2 回までで、5 秒を待たずに外す', () => {
    const step = slowFrames();
    guard();
    lose();
    vi.advanceTimersByTime(3000);
    // 2 回数え直した後、0.6 秒を過ぎた最初のコマ（750ms）の次のコマで外れる
    for (let i = 0; i < 5; i += 1) step(250);
    expect(shields()).toHaveLength(1);
    step(250);
    expect(shields()).toHaveLength(0);
  });

  it('0.6 秒を超える長い詰まりは、何回目でも数え直す（詰まりの間に触れた指が後から届くため）', () => {
    const step = slowFrames();
    guard();
    lose();
    vi.advanceTimersByTime(3000);
    for (const ms of [250, 250, 900, 900, 16, 16]) step(ms);
    expect(shields()).toHaveLength(1);
    step(600);
    step(16);
    expect(shields()).toHaveLength(0);
  });

  it('最初の指（isPrimary）が触れたら、離した知らせの無い前の指は忘れる', () => {
    guard();
    point('pointerdown', 1);
    lose();
    vi.advanceTimersByTime(3700);
    point('pointerdown', 2, true);
    point('pointerup', 2, true);
    vi.advanceTimersByTime(600 + FRAMES);
    expect(shields()).toHaveLength(0);
  });

  it('案内が出てすぐ描画が戻っても板は 1 枚で、消えてから 0.6 秒覆う', () => {
    guard();
    lose();
    vi.advanceTimersByTime(3300);
    restore();
    expect(shields()).toHaveLength(1);
    vi.advanceTimersByTime(599);
    expect(shields()).toHaveLength(1);
    vi.advanceTimersByTime(1 + FRAMES);
    expect(shields()).toHaveLength(0);
  });

  it('出ている間は、撮った写真の画面の aria-modal を外し、消えたら戻す（読み上げソフトで案内へ移れるように）', () => {
    const photo = document.createElement('div');
    photo.setAttribute('aria-modal', 'true');
    document.body.append(photo);
    guard();
    lose();
    vi.advanceTimersByTime(2999);
    expect(photo.getAttribute('aria-modal')).toBe('true');
    vi.advanceTimersByTime(1);
    expect(photo.getAttribute('aria-modal')).toBe('false');
    closeButton().click();
    expect(photo.getAttribute('aria-modal')).toBe('true');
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
    vi.stubGlobal('window', { location, addEventListener: vi.fn() });
    createContextGuard().watch(gl);
    lose();
    vi.advanceTimersByTime(4000);
    reloadButton().click();
    expect(location.reload).toHaveBeenCalledTimes(1);
  });
});
