import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { LOAD_GUARD, SLOW_MS } from './loadGuard';
import { renderArPage } from './page';

const FAILED =
  'AR を読み込めませんでした。電波の良い場所で開き直してください。直らないときは、Safari や Chrome を新しくしてから開いてください';
const SLOW =
  '読み込みに時間がかかっています。このままお待ちください。進まないときは、電波の良い場所で開き直してください';
const editor = { base: '/ar/p1/', view: null, selected: null, revision: 0 };

const go = () => document.getElementById('go') as HTMLButtonElement;
const start = () => document.getElementById('start') as HTMLElement;
const boxes = () => [...document.querySelectorAll('.load-trouble')];
const shown = () => boxes().map((box) => box.querySelector('p')?.textContent);
const role = () => document.querySelector('.load-trouble p')?.getAttribute('role');
// 見張りは MutationObserver で開始ボタンを見ているので、その知らせが届くのを待つ
const settle = () => Promise.resolve();

/** ページを開いたところ（プログラムはまだ届いていない）。innerHTML の script は動かないので、見張りだけを動かす */
function open(config: typeof editConfig | typeof itConfig = editConfig) {
  const doc = new DOMParser().parseFromString(renderArPage(config), 'text/html');
  const code = [...doc.querySelectorAll('script:not([type])')].map((s) => s.textContent);
  document.body.innerHTML = doc.body.innerHTML;
  const script = document.createElement('script');
  script.textContent = code.join('\n');
  document.head.append(script);
  script.remove();
}
/** プログラム（またはその中から読むファイル）の通信が失敗したとき */
const failModule = () =>
  document.querySelector('script[type="module"]')?.dispatchEvent(new Event('error'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // jsdom には無い（ES モジュールを知るブラウザにはある）
  Object.defineProperty(HTMLScriptElement.prototype, 'noModule', {
    value: false,
    configurable: true,
  });
});
afterEach(async () => {
  // 押せるようにして見張りを終わらせる（window のリスナーを次のテストに残さない）
  for (const button of document.querySelectorAll<HTMLButtonElement>('#go')) button.disabled = false;
  await settle();
  document.body.innerHTML = '';
  Reflect.deleteProperty(HTMLScriptElement.prototype, 'noModule');
  vi.useRealTimers();
});

describe('AR ページを読み込めない・時間がかかるときの案内（ar-load-trouble.md）', () => {
  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])('%s: プログラムを読み込めないと、理由と「開き直す」を出す（R1）', (_name, config) => {
    open(config);
    expect(boxes()).toHaveLength(0);
    failModule();
    expect(shown()).toEqual([FAILED]);
    expect(role()).toBe('alert');
    expect(document.querySelector('.load-trouble button')?.textContent).toBe('開き直す');
    expect(go().disabled).toBe(true);
    expect(start().classList.contains('lp-load-failed')).toBe(true);
  });

  it('プログラムの書き方が読めない・途中で止まったときも出す（R1）', () => {
    open();
    window.dispatchEvent(new ErrorEvent('error', { message: 'SyntaxError' }));
    expect(shown()).toEqual([FAILED]);
  });

  it('ES モジュールを知らないブラウザでは、開いてすぐ出す（R1）', () => {
    Reflect.deleteProperty(HTMLScriptElement.prototype, 'noModule');
    open();
    expect(shown()).toEqual([FAILED]);
  });

  it('画像やほかの script の失敗では出さない（R1）', () => {
    open();
    const img = document.createElement('img');
    const script = document.createElement('script');
    start().append(img, script);
    img.dispatchEvent(new Event('error'));
    script.dispatchEvent(new Event('error'));
    expect(boxes()).toHaveLength(0);
  });

  it(`${SLOW_MS} ミリ秒たっても押せないと、待てることと「開き直す」を出し、押せるようになったら消す（R2）`, async () => {
    open();
    vi.advanceTimersByTime(7999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(shown()).toEqual([SLOW]);
    expect(role()).toBe('status');
    expect(start().classList.contains('lp-load-failed')).toBe(false);
    go().disabled = false;
    await settle();
    expect(boxes()).toHaveLength(0);
  });

  it('時間がかかった後に読み込めないと分かったら、文を替える（R2）', () => {
    open();
    vi.advanceTimersByTime(8000);
    failModule();
    expect(shown()).toEqual([FAILED]);
  });

  it('読み込めないと分かった後に、「時間がかかっています」へ替えない（R1）', () => {
    open();
    failModule();
    vi.advanceTimersByTime(8000);
    expect(shown()).toEqual([FAILED]);
  });

  it('途中の例外の後でも、開始ボタンが押せるようになったら消す（R5）', async () => {
    open();
    window.dispatchEvent(new ErrorEvent('error'));
    go().disabled = false;
    await settle();
    expect(boxes()).toHaveLength(0);
    expect(start().classList.contains('lp-load-failed')).toBe(false);
  });

  it('押せるようになった後は、開始の途中でまた押せなくなっても、例外が出ても、出さない（R5）', async () => {
    open();
    go().disabled = false;
    await settle();
    go().disabled = true;
    vi.advanceTimersByTime(8000);
    window.dispatchEvent(new ErrorEvent('error'));
    expect(boxes()).toHaveLength(0);
  });

  it('LP を閉じて始まっている（プレビューの体験画面）ときは出さない（R5）', async () => {
    open();
    start().style.display = 'none';
    await settle();
    vi.advanceTimersByTime(8000);
    expect(boxes()).toHaveLength(0);
  });

  it('3D を使えない案内が出ているときは重ねない（R5）', async () => {
    open();
    const guide = document.createElement('p');
    guide.className = 'lp-unsupported';
    go().after(guide);
    await settle();
    vi.advanceTimersByTime(8000);
    expect(boxes()).toHaveLength(0);
  });

  it('見張りはプログラムより前に置く（読み込みの失敗を聞き逃さない）', () => {
    for (const config of [editConfig, itConfig]) {
      const html = renderArPage(config);
      expect(html.indexOf(LOAD_GUARD)).toBeGreaterThan(html.indexOf('id="go"'));
      expect(html.indexOf(LOAD_GUARD)).toBeLessThan(html.indexOf('<script type="module">'));
    }
  });

  it('編集画面のプレビューには付けない（R6）', () => {
    for (const config of [editConfig, itConfig]) {
      expect(renderArPage(config, { ...editor, mode: 'lp' })).not.toContain('load-trouble');
    }
  });

  it('ES5 の書き方だけを使う（古いブラウザでも案内が動く）', () => {
    expect(LOAD_GUARD).not.toMatch(/\b(let|const|class|async|await)\b|=>|`|\?\.|\?\?/);
  });
});
