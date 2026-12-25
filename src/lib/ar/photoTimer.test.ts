import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindPhotoButtons, bindPhotoTimer, focusShutter } from '../../../runtime/photo-timer.js';

let shoot: ReturnType<typeof vi.fn<() => void>>;
let onCancel: ReturnType<typeof vi.fn<() => void>>;
let countAndShoot: (atLeast: number) => void;
let busy: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<button id="photo" aria-label="撮影"></button><button id="photoTimer" aria-label="タイマー なし"><span>タイマー</span></button><div id="photoCount"></div>';
  shoot = vi.fn();
  onCancel = vi.fn();
  busy = false;
  countAndShoot = bindPhotoTimer({
    shutter: get('photo'),
    choice: get('photoTimer') as HTMLButtonElement,
    count: get('photoCount'),
    isBusy: () => busy,
    shoot,
    onCancel,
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
const nameOf = (button: HTMLElement) => button.getAttribute('aria-label');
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
      return [nameOf(choice()), choice().textContent];
    });
    expect(labels).toEqual([
      ['タイマー 3秒', '3秒'],
      ['タイマー 10秒', '10秒'],
      ['タイマー なし', 'タイマー'],
    ]);
  });

  it('なしなら、押した瞬間に 1 回だけ撮る', () => {
    shutter().click();
    expect(shoot).toHaveBeenCalledTimes(1);
    expect(count()).toBe('');
    expect(nameOf(shutter())).toBe('撮影');
  });

  it('3 秒なら 3・2・1 と数えてから撮り、秒数は残る', () => {
    choose(3);
    shutter().click();
    expect(count()).toBe('3');
    expect(nameOf(shutter())).toBe('中止');
    expect(shutter().className).toBe('counting');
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
    expect(nameOf(shutter())).toBe('撮影');
    expect(choice().disabled).toBe(false);
    expect(nameOf(choice())).toBe('タイマー 3秒');
    vi.advanceTimersByTime(20_000);
    expect(shoot).toHaveBeenCalledTimes(1);
  });

  it('数えている間だけページに印を付ける（カードが開いても、中止のボタンのある帯をしまわないように）', () => {
    const marked = () => document.body.classList.contains('photo-counting');
    choose(3);
    expect(marked()).toBe(false);
    shutter().click();
    expect(marked()).toBe(true);
    vi.advanceTimersByTime(1000);
    shutter().click();
    expect(nameOf(shutter())).toBe('撮影');
    expect(marked()).toBe(false);
  });

  it('中止すると撮らず、もう一度押すと初めから数える', () => {
    choose(10);
    shutter().click();
    vi.advanceTimersByTime(1000);
    expect(count()).toBe('9');
    shutter().click();
    expect(count()).toBe('');
    expect(nameOf(shutter())).toBe('撮影');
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
    choose(3);
    busy = true;
    shutter().click();
    expect(count()).toBe('');
    vi.advanceTimersByTime(5000);
    expect(shoot).not.toHaveBeenCalled();
  });

  it('写真を作っている間は、秒数を変えない（続けて押した「中止」が、同じ所のタイマーに当たることがある）', () => {
    busy = true;
    choice().click();
    expect(nameOf(choice())).toBe('タイマー なし');
  });

  it('タイマー なしでも、写真を作っている間・プレビューの間は撮らない', () => {
    busy = true;
    shutter().click();
    expect(shoot).not.toHaveBeenCalled();
  });
});

describe('bindPhotoTimer の、ほかのボタンからの撮影（find-game-clear-photo.md）', () => {
  it('タイマーなしでも、頼んだ 3 秒を数えてから 1 回だけ撮り、選んだ秒数は変えない', () => {
    countAndShoot(3);
    expect(count()).toBe('3');
    expect(nameOf(shutter())).toBe('中止');
    vi.advanceTimersByTime(2999);
    expect(shoot).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(shoot).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(nameOf(choice())).toBe('タイマー なし');
    expect(count()).toBe('');
  });

  it.each([3, 10] as const)('%i 秒を選んでいればその秒数を数え、選択は残る', (seconds) => {
    choose(seconds);
    countAndShoot(3);
    expect(count()).toBe(String(seconds));
    vi.advanceTimersByTime(seconds * 1000);
    expect(shoot).toHaveBeenCalledTimes(1);
    expect(nameOf(choice())).toBe(`タイマー ${seconds}秒`);
  });

  it('すでに数えていれば、数え直さずに続け、1 回だけ撮る', () => {
    choose(10);
    shutter().click();
    vi.advanceTimersByTime(4000);
    countAndShoot(3);
    expect(count()).toBe('6');
    vi.advanceTimersByTime(20000);
    expect(shoot).toHaveBeenCalledTimes(1);
  });

  it('写真を作っている・プレビューを出している間は何もしない', () => {
    busy = true;
    countAndShoot(3);
    vi.advanceTimersByTime(5000);
    expect(count()).toBe('');
    expect(shoot).not.toHaveBeenCalled();
  });

  it.each([
    ['「中止」', () => shutter().click()],
    ['Esc', () => press('Escape')],
    ['画面が隠れた', () => setVisibility('hidden')],
  ])('%s で止めたら 1 回だけ知らせ、撮らない', (_, cancel) => {
    countAndShoot(3);
    vi.advanceTimersByTime(1000);
    cancel();
    expect(onCancel).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(shoot).not.toHaveBeenCalled();
    setVisibility('hidden');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('数えていないときの Esc・画面が隠れたときは知らせない', () => {
    press('Escape');
    setVisibility('hidden');
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('bindPhotoButtons（写真のプレビューが開いた直後の操作。photo-timer.md の決定 7）', () => {
  let hold: () => void;
  let ready: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    document.body.innerHTML = '<div id="row"><button id="photoClose">閉じる</button></div>';
    ready = vi.fn();
    hold = bindPhotoButtons(get('row'), ready);
  });

  it('開いてから 0.6 秒はボタンを操作できなくし、過ぎたら戻して知らせる', () => {
    hold();
    vi.advanceTimersByTime(599);
    expect(get('row').inert).toBe(true);
    expect(ready).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(get('row').inert).toBe(false);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  function pointer(type: string, pointerId = 1, isPrimary = true) {
    const event = Object.assign(new Event(type, { bubbles: true }), { pointerId, isPrimary });
    document.body.dispatchEvent(event);
  }

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    '触れている間は戻さず、離してから 0.6 秒で戻す（%s。スマホのクリックは離した所に届くため）',
    (release) => {
      hold();
      vi.advanceTimersByTime(500);
      pointer('pointerdown');
      vi.advanceTimersByTime(2000);
      expect(get('row').inert).toBe(true);
      pointer(release);
      vi.advanceTimersByTime(599);
      expect(get('row').inert).toBe(true);
      vi.advanceTimersByTime(1);
      expect(get('row').inert).toBe(false);
      expect(ready).toHaveBeenCalledTimes(1);
    },
  );

  it('開く前から触れている指も、離すまで待つ', () => {
    pointer('pointerdown');
    pointer('pointerdown', 2, false);
    hold();
    pointer('pointerup');
    vi.advanceTimersByTime(2000);
    expect(get('row').inert).toBe(true);
    pointer('pointerup', 2, false);
    vi.advanceTimersByTime(600);
    expect(get('row').inert).toBe(false);
  });

  it('離した知らせが届かないままでも、開いてから 5 秒で戻す（キーボード・読み上げでも閉じられるように）', () => {
    pointer('pointerdown');
    hold();
    vi.advanceTimersByTime(4999);
    expect(get('row').inert).toBe(true);
    vi.advanceTimersByTime(1);
    expect(get('row').inert).toBe(false);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('5 秒の間際に触れても、5 秒を超えて待たず、1 回だけ知らせる', () => {
    hold();
    vi.advanceTimersByTime(500);
    pointer('pointerdown');
    vi.advanceTimersByTime(4300);
    pointer('pointerup');
    vi.advanceTimersByTime(200);
    expect(get('row').inert).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('離した知らせが届かなかった指があっても、次に触れて離せば戻る', () => {
    pointer('pointerdown', 7);
    hold();
    pointer('pointerdown', 8);
    pointer('pointerup', 8);
    vi.advanceTimersByTime(600);
    expect(get('row').inert).toBe(false);
  });

  it('操作できるようになった後に触れても、止め直さない', () => {
    hold();
    vi.advanceTimersByTime(600);
    pointer('pointerdown');
    pointer('pointerup');
    vi.advanceTimersByTime(600);
    expect(get('row').inert).toBe(false);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('続けて撮ったときも、開くたびに 0.6 秒止める', () => {
    hold();
    vi.advanceTimersByTime(5000);
    hold();
    vi.advanceTimersByTime(599);
    expect(get('row').inert).toBe(true);
    vi.advanceTimersByTime(1);
    expect(get('row').inert).toBe(false);
    expect(ready).toHaveBeenCalledTimes(2);
  });

  it('Enter を押したままにして届くくり返しは、ボタンに渡さない', () => {
    expect(press('Enter', get('photoClose'), true).defaultPrevented).toBe(true);
    expect(press('Enter', get('photoClose')).defaultPrevented).toBe(false);
  });
});

describe('focusShutter（撮影のボタンへフォーカスを戻す）', () => {
  const page = (bar: string, info: string, done: string) => {
    document.body.innerHTML = `<div style="visibility: ${bar}"><button id="photo"></button></div>
      <div id="done" class="dialog" ${done}><button class="btn-close" id="doneClose"></button></div>
      <div class="part-info" ${info}><button class="btn-close" id="infoClose"></button></div>`;
    focusShutter(get('photo'));
    return document.activeElement?.id;
  };

  it('見えていれば、撮影のボタンに戻す', () => {
    expect(page('visible', 'hidden', 'hidden')).toBe('photo');
  });

  it('カードが開いていて操作の帯がしまわれていれば、そのカードの「閉じる」に移す', () => {
    expect(page('hidden', '', 'hidden')).toBe('infoClose');
    expect(page('hidden', 'hidden', '')).toBe('doneClose');
  });
});
