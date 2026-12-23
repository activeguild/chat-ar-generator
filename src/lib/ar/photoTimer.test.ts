import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindPhotoTimer, guardPhotoView } from '../../../runtime/photo-timer.js';

let shoot: ReturnType<typeof vi.fn<() => void>>;
let busy: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<button id="photo">撮影</button><button id="photoTimer">タイマー なし</button><div id="photoCount"></div>';
  shoot = vi.fn();
  busy = false;
  bindPhotoTimer({
    shutter: get('photo'),
    choice: get('photoTimer') as HTMLButtonElement,
    count: get('photoCount'),
    isBusy: () => busy,
    shoot,
  });
});

afterEach(() => {
  // 数えたまま終わったテストの Esc・隠れたときの処理を、次のテストに残さない
  setVisibility('hidden');
  vi.useRealTimers();
});

const get = (id: string) => document.getElementById(id) as HTMLElement;
const shutter = () => get('photo');
const choice = () => get('photoTimer') as HTMLButtonElement;
const count = () => get('photoCount').textContent;
const choose = (seconds: 3 | 10) => {
  choice().click();
  if (seconds === 10) choice().click();
};

function setVisibility(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

function press(key: string, target: EventTarget = document.body, repeat = false) {
  const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('bindPhotoTimer（セルフタイマー。photo-timer.md）', () => {
  it('押すたびに 3 秒 → 10 秒 → なし と変わる', () => {
    const labels = [1, 2, 3].map(() => {
      choice().click();
      return choice().textContent;
    });
    expect(labels).toEqual(['タイマー 3秒', 'タイマー 10秒', 'タイマー なし']);
  });

  it('なしなら、押した瞬間に 1 回だけ撮る', () => {
    shutter().click();
    expect(shoot).toHaveBeenCalledTimes(1);
    expect(count()).toBe('');
    expect(shutter().textContent).toBe('撮影');
  });

  it('3 秒なら 3・2・1 と数えてから撮り、秒数は残る', () => {
    choose(3);
    shutter().click();
    expect(count()).toBe('3');
    expect(shutter().textContent).toBe('中止');
    expect(choice().disabled).toBe(true);
    vi.advanceTimersByTime(999);
    expect(count()).toBe('3');
    vi.advanceTimersByTime(1);
    expect(count()).toBe('2');
    vi.advanceTimersByTime(1000);
    expect(count()).toBe('1');
    vi.advanceTimersByTime(999);
    expect(shoot).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(shoot).toHaveBeenCalledTimes(1);
    expect(count()).toBe('');
    expect(shutter().textContent).toBe('撮影');
    expect(choice().disabled).toBe(false);
    expect(choice().textContent).toBe('タイマー 3秒');
    vi.advanceTimersByTime(20_000);
    expect(shoot).toHaveBeenCalledTimes(1);
  });

  it('中止すると撮らず、もう一度押すと初めから数える', () => {
    choose(10);
    shutter().click();
    vi.advanceTimersByTime(1000);
    expect(count()).toBe('9');
    shutter().click();
    expect(count()).toBe('');
    expect(shutter().textContent).toBe('撮影');
    expect(choice().disabled).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(shoot).not.toHaveBeenCalled();
    shutter().click();
    expect(count()).toBe('10');
  });

  it('続けて押した 2 回目（0.5 秒まで）では止まらない', () => {
    choose(3);
    shutter().click();
    vi.advanceTimersByTime(499);
    shutter().click();
    expect(count()).toBe('3');
    vi.advanceTimersByTime(1);
    shutter().click();
    expect(count()).toBe('');
  });

  it('「中止」を続けて押した 2 回目（0.5 秒まで）では、数え始めない', () => {
    choose(3);
    shutter().click();
    vi.advanceTimersByTime(1000);
    shutter().click();
    vi.advanceTimersByTime(499);
    shutter().click();
    expect(count()).toBe('');
    vi.advanceTimersByTime(1);
    shutter().click();
    expect(count()).toBe('3');
  });

  it('Enter を押したままにして届くくり返しは、ボタンに渡さない', () => {
    expect(press('Enter', shutter(), true).defaultPrevented).toBe(true);
    expect(press('Enter', shutter()).defaultPrevented).toBe(false);
  });

  it('Esc は数えている間だけ止めるのに使い、ほかの Esc の処理に渡さない印を付ける', () => {
    expect(press('Escape').defaultPrevented).toBe(false);
    choose(3);
    shutter().click();
    expect(press('a').defaultPrevented).toBe(false);
    expect(count()).toBe('3');
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(count()).toBe('');
    vi.advanceTimersByTime(5000);
    expect(shoot).not.toHaveBeenCalled();
  });

  it('画面が隠れたら止める。見えるようになっただけでは止めない', () => {
    choose(10);
    shutter().click();
    setVisibility('visible');
    expect(count()).toBe('10');
    setVisibility('hidden');
    expect(count()).toBe('');
    vi.advanceTimersByTime(20_000);
    expect(shoot).not.toHaveBeenCalled();
  });

  it('写真を作っている間・プレビューの間は、数え始めない', () => {
    busy = true;
    choose(3);
    shutter().click();
    expect(count()).toBe('');
    vi.advanceTimersByTime(5000);
    expect(shoot).not.toHaveBeenCalled();
  });

  it('タイマー なしでも、写真を作っている間・プレビューの間は撮らない', () => {
    busy = true;
    shutter().click();
    expect(shoot).not.toHaveBeenCalled();
  });
});

describe('guardPhotoView（写真のプレビューが開いた直後の操作。photo-timer.md の決定 7）', () => {
  let opened: () => void;
  let closed: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    document.body.innerHTML = '<div id="photoView"><button id="photoClose">閉じる</button></div>';
    opened = guardPhotoView(get('photoView'));
    closed = vi.fn();
    get('photoClose').addEventListener('click', closed);
  });

  /** at の時刻に届いた操作。detail は、指・マウスのクリックなら 1、キーなら 0 */
  function send(type: 'pointerdown' | 'click', at: number, detail = 1) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail });
    Object.defineProperty(event, 'timeStamp', { value: at });
    get('photoClose').dispatchEvent(event);
  }

  it('開いてから 0.6 秒までに押し始めたクリックは、離すのが遅れても捨てる', () => {
    opened();
    const at = performance.now();
    send('pointerdown', at + 599);
    send('click', at + 900);
    expect(closed).not.toHaveBeenCalled();
    send('pointerdown', at + 600);
    send('click', at + 610);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('キーの操作は、届いた時刻で見る', () => {
    opened();
    const at = performance.now();
    send('pointerdown', at - 5000);
    send('click', at + 599, 0);
    expect(closed).not.toHaveBeenCalled();
    send('click', at + 600, 0);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('読み上げの機能など、押し始めの無いクリックも届いた時刻で見る', () => {
    opened();
    const at = performance.now();
    send('click', at + 599);
    expect(closed).not.toHaveBeenCalled();
    send('click', at + 600);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('Enter を押したままにして届くくり返しは、ボタンに渡さない', () => {
    expect(press('Enter', get('photoClose'), true).defaultPrevented).toBe(true);
    expect(press('Enter', get('photoClose')).defaultPrevented).toBe(false);
  });
});
