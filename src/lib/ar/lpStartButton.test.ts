import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  coverHud,
  keepStartInView,
  leaveLp,
  lpHasFocus,
} from '../../../runtime/lp-start-button.js';

const MARGIN = 6;
let resized: () => void;
let slotBottom: number;
let buttonTop: number;
let buttonHeight: number;

const start = () => document.getElementById('start') as HTMLElement;
const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top }) as DOMRect;

/** 並びの場所（前の部品の下の端）と、実際に見えている場所を決めて、スクロールしたことにする */
function show(at: { slotBottom: number; buttonTop: number }) {
  ({ slotBottom, buttonTop } = at);
  start().dispatchEvent(new Event('scroll'));
}

beforeEach(() => {
  document.body.innerHTML = `<div id="start"><div class="intro"><p>説明</p><button id="go" style="margin-top: ${MARGIN}px">始める</button><p>注意</p></div></div>`;
  slotBottom = 300;
  buttonTop = 306;
  buttonHeight = 48;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.id === 'go'
      ? rect(buttonTop, buttonTop + buttonHeight)
      : rect(slotBottom, slotBottom);
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
    },
  );
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('keepStartInView（開始ボタンを画面の中に残す）', () => {
  it('残す見た目のクラスを付け、並びの場所にある間は、重なっている印を付けない（R1・R4）', () => {
    keepStartInView();
    expect(start().className).toBe('lp-start-keep');
  });

  it('並びの場所から上・下に離れて出ている間だけ、重なっている印を付ける（R2）', () => {
    keepStartInView();
    // 置き場所が画面の下に隠れ、下の端に出ている
    show({ slotBottom: 900, buttonTop: 640 });
    expect(start().className).toBe('lp-start-keep lp-start-stuck');
    show({ slotBottom: 500, buttonTop: 506 });
    expect(start().className).toBe('lp-start-keep');
    // 上に隠れ、上の端に出ている
    show({ slotBottom: -200, buttonTop: 12 });
    expect(start().className).toBe('lp-start-keep lp-start-stuck');
  });

  it('小数の誤差では、重なっているとみなさない', () => {
    keepStartInView();
    show({ slotBottom: 300.4, buttonTop: 305.9 });
    expect(start().className).toBe('lp-start-keep');
    show({ slotBottom: 300, buttonTop: 307.5 });
    expect(start().className).toBe('lp-start-keep lp-start-stuck');
  });

  it('スクロールしなくても、LP の高さが変われば見直す（よくある質問の開閉。R4 境界）', () => {
    keepStartInView();
    slotBottom = 900;
    buttonTop = 640;
    resized();
    expect(start().className).toBe('lp-start-keep lp-start-stuck');
  });

  it('選んだ部品をボタンの下に隠さないよう、ボタンの高さを CSS に渡す（文字を大きくすると高さが変わる。R5）', () => {
    keepStartInView();
    expect(start().style.getPropertyValue('--lp-go-height')).toBe('48px');
    buttonHeight = 156;
    resized();
    expect(start().style.getPropertyValue('--lp-go-height')).toBe('156px');
  });

  it('ResizeObserver の無いブラウザでも、スクロールすれば見直す', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    keepStartInView();
    show({ slotBottom: 900, buttonTop: 640 });
    expect(start().className).toBe('lp-start-keep lp-start-stuck');
  });

  it('部品の並びと、開始ボタンの直後の部品の間隔（#go + …）を変えない', () => {
    keepStartInView();
    expect(document.querySelector('#go + p')?.textContent).toBe('注意');
    const slot = document.querySelector('.intro > .lp-start-slot') as HTMLElement;
    expect(slot.nextElementSibling?.id).toBe('go');
    expect(slot.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('leaveLp（開始画面から体験に移る。ar-keyboard.md の R4）', () => {
  const snd = () => document.getElementById('snd') as HTMLElement;

  beforeEach(() => {
    document.body.innerHTML =
      '<div class="hud"><button id="snd">音</button></div><div class="hud"></div><div id="start"><button id="go">始める</button></div>';
    coverHud();
  });

  it('開始画面の間は体験中の部品を選べなくし、体験に移ると開始画面を隠して選べるようにする', () => {
    for (const hud of document.querySelectorAll<HTMLElement>('.hud')) expect(hud.inert).toBe(true);
    leaveLp();
    expect(start().style.display).toBe('none');
    for (const hud of document.querySelectorAll<HTMLElement>('.hud')) expect(hud.inert).toBe(false);
  });

  it('触って操作している間だけ、キーの操作の枠を出さない印を付ける', () => {
    const marked = () => document.body.classList.contains('by-pointer');
    expect(marked()).toBe(false);
    window.dispatchEvent(new Event('pointerdown'));
    expect(marked()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(marked()).toBe(false);
  });

  it('開始ボタンにフォーカスがあったら、ページの先頭に戻す。何も選ばず、body に属性を残さない', () => {
    const focus = vi.spyOn(document.body, 'focus');
    document.getElementById('go')?.focus();
    leaveLp();
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(document.activeElement).toBe(document.body);
    expect(document.body.hasAttribute('tabindex')).toBe(false);
  });

  it('許可の答えを待つ間に開始ボタンのフォーカスが外れても、押したときにあったら先頭に戻す', () => {
    const go = document.getElementById('go') as HTMLButtonElement;
    go.focus();
    const hadFocus = lpHasFocus();
    go.disabled = true;
    go.blur();
    expect(lpHasFocus()).toBe(false);
    const focus = vi.spyOn(document.body, 'focus');
    leaveLp(hadFocus);
    expect(focus).toHaveBeenCalledOnce();
  });

  it('ほかの所にフォーカスがあったら動かさない', () => {
    snd().focus();
    leaveLp();
    expect(document.activeElement).toBe(snd());
  });
});
