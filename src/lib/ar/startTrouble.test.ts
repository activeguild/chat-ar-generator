import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startImageTracking } from '../../../runtime/image-tracking.js';
import { cameraTrouble, showTrouble } from '../../../runtime/start-trouble.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { renderImageTrackingPage } from '../imageTracking/page';

const REASONS = {
  camera: 'カメラを使えません',
  noApi: 'このブラウザではカメラを使えません',
  noCamera: 'カメラが見つかりません',
  unsupported: 'この端末・ブラウザでは使えません',
  load: 'AR のデータを読み込めませんでした',
};
const heading = () => note().querySelector('h2')?.textContent;
const hints = () => [...note().querySelectorAll('p:not([role])')].map((p) => p.textContent);
const writeText = vi.fn();
// jsdom には無い
const scrollIntoView = vi.fn();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
const note = () => document.getElementById('note') as HTMLElement;
const labels = () => [...document.querySelectorAll('.trouble button')].map((b) => b.textContent);
const press = (label: string) => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  (found as HTMLButtonElement).click();
};

beforeEach(() => {
  document.body.innerHTML =
    '<div class="hud hud-bottom"><div class="note" id="note" role="status"></div></div>';
  window.history.replaceState(null, '', '/ar/p1/?shop=2');
  writeText.mockReset().mockResolvedValue(undefined);
  setClipboard({ writeText });
  Element.prototype.scrollIntoView = scrollIntoView.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(window, 'matchMedia');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('showTrouble（始められないときの案内）', () => {
  it.each([
    [
      'camera',
      [
        'カメラの使用を許可してから、もう一度開いてください。',
        '直らないときや、LINE などのアプリの中で開いているときは、リンクをコピーして、Safari や Chrome で開いてください。',
      ],
      ['開き直す', 'リンクをコピー'],
    ],
    ['noApi', ['リンクをコピーして、Safari や Chrome で開いてください。'], ['リンクをコピー']],
    ['noCamera', ['リンクをコピーして、カメラのあるスマホで開いてください。'], ['リンクをコピー']],
    [
      'unsupported',
      ['リンクをコピーして、別のブラウザかスマホで開いてください。'],
      ['リンクをコピー'],
    ],
  ] as const)('%s: 理由・次にすること・ボタンを出す', (kind, next, buttons) => {
    showTrouble(note(), kind);
    expect(heading()).toBe(REASONS[kind]);
    expect(hints()).toEqual(next);
    expect(labels()).toEqual(buttons);
    // 塗るボタンは 1 つだけ
    expect([...note().querySelectorAll('.btn-main')].map((b) => b.textContent)).toEqual([
      buttons[0],
    ]);
  });

  it('データを読めないときは、開き直すボタンだけを出す', () => {
    showTrouble(note(), 'load');
    expect(heading()).toBe(REASONS.load);
    expect(hints()).toEqual(['電波の良い場所で、開き直してください。']);
    expect(labels()).toEqual(['開き直す']);
  });

  it('横に持ったスマホで左右に並べられるよう、読む所とボタンを分けて持つ', () => {
    showTrouble(note(), 'camera');
    const [text, actions] = document.querySelector('.trouble')?.children ?? [];
    expect(text?.querySelector('h2')?.textContent).toBe(REASONS.camera);
    expect(text?.querySelector('button')).toBeNull();
    expect(actions?.querySelectorAll('button')).toHaveLength(2);
    expect(actions?.querySelector('[role="status"]')).not.toBeNull();
  });

  it('続けて呼ばれても、最初の理由とボタンのままにする', () => {
    showTrouble(note(), 'camera');
    showTrouble(note(), 'unsupported');
    expect(note().textContent).toContain(REASONS.camera);
    expect(note().textContent).not.toContain(REASONS.unsupported);
    expect(labels()).toEqual(['開き直す', 'リンクをコピー']);
  });

  it('プレビューでは理由の文だけを出す', () => {
    showTrouble(note(), 'unsupported', { preview: true });
    expect(note().textContent).toBe(REASONS.unsupported);
    expect(labels()).toEqual([]);
  });

  it('「開き直す」でページを読み込み直す', () => {
    const reload = vi.fn();
    showTrouble(note(), 'camera', { reload });
    expect(reload).not.toHaveBeenCalled();
    press('開き直す');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('「リンクをコピー」で、いまのページの URL をコピーして伝える', async () => {
    showTrouble(note(), 'camera');
    press('リンクをコピー');
    await settle();
    expect(writeText.mock.calls).toEqual([[`${window.location.origin}/ar/p1/?shop=2`]]);
    const result = document.querySelector('.trouble [role="status"]');
    expect(result?.textContent).toBe('リンクをコピーしました');
    // 低い画面ではカードがスクロールするので、結果が見える所まで動かす
    expect(scrollIntoView.mock.contexts).toEqual([result]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    // もう一度押したら、同じ文でも読み上げ・表示が新しくなるよう、いったん消す
    press('リンクをコピー');
    expect(result?.textContent).toBe('');
    await settle();
    expect(result?.textContent).toBe('リンクをコピーしました');
  });

  it.each(['機能が無い', '断られた'])('コピーできない（%s）ときは URL を文で出す', async (why) => {
    if (why === '機能が無い') setClipboard(undefined);
    else writeText.mockRejectedValueOnce(new DOMException('refused', 'NotAllowedError'));
    showTrouble(note(), 'camera');
    press('リンクをコピー');
    await settle();
    expect(document.querySelector('.trouble [role="status"]')?.textContent).toBe(
      `このリンクをコピーして開いてください: ${window.location.origin}/ar/p1/?shop=2`,
    );
  });
});

describe('cameraTrouble（エンジンが返す理由の見分け）', () => {
  it('カメラが無いときだけ分け、それ以外は「使えない」にまとめる', () => {
    expect(cameraTrouble('NO_CAMERA')).toBe('noCamera');
    for (const reason of ['DENY_CAMERA', 'UNSPECIFIED', undefined]) {
      expect(cameraTrouble(reason)).toBe('camera');
    }
  });
});

describe('画像トラッキングのページ', () => {
  const failing = {
    WebGLRenderer: class {
      constructor() {
        throw new Error('Error creating WebGL context.');
      }
    },
  };
  function open(search = '') {
    window.history.replaceState(null, '', `/ar/p1/${search}`);
    window.matchMedia = vi.fn(() => ({ matches: false })) as never;
    const html = renderImageTrackingPage(itConfig);
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    startImageTracking(failing, itConfig);
  }

  it('3D を使えない端末では、開始ボタンを押すと理由とボタンが出る', () => {
    open();
    expect(labels()).toEqual([]);
    (document.getElementById('go') as HTMLButtonElement).click();
    expect(note().textContent).toContain(REASONS.unsupported);
    expect(labels()).toEqual(['リンクをコピー']);
  });

  it('プレビューでは理由の文だけが出る', () => {
    open('?mode=experience');
    expect(note().textContent).toBe(REASONS.unsupported);
    expect(labels()).toEqual([]);
  });
});
