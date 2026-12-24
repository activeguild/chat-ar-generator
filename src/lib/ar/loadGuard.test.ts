import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { renderImageTrackingPage } from '../imageTracking/page';
import { SLOW_MS } from './loadGuard';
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

const links = () => [...document.querySelectorAll('link')];
/** 生成ページの CSS。jsdom は CSS を読まないので、届いたかどうか（sheet）を付ける */
function cssArrives(arrived: boolean) {
  for (const old of links()) old.remove();
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'http://localhost:3000/ar360.css';
  Object.defineProperty(link, 'sheet', { value: arrived ? {} : null });
  document.head.append(link);
}
const programError = (filename: string, message = 'SyntaxError') =>
  window.dispatchEvent(new ErrorEvent('error', { message, filename }));
const OURS = 'http://localhost:3000/ar360.js';

/** ページを開いたところ（プログラムはまだ届いていない）。innerHTML の script は動かないので、見張りだけを動かす */
function open(config: typeof editConfig | typeof itConfig = editConfig, css = true) {
  const doc = new DOMParser().parseFromString(renderArPage(config), 'text/html');
  const code = [...doc.querySelectorAll('script:not([type])')].map((s) => s.textContent);
  document.body.innerHTML = doc.body.innerHTML;
  cssArrives(css);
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
  cssArrives(true);
  await settle();
  for (const box of boxes()) box.remove();
  document.documentElement.classList.remove('load-failed', 'load-bare');
  for (const link of links()) link.remove();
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
    expect(document.documentElement.classList.contains('load-failed')).toBe(true);
  });

  it('プログラムの書き方が読めない・途中で止まったときも出す（R1）', () => {
    open();
    programError(OURS);
    expect(shown()).toEqual([FAILED]);
  });

  it('ES モジュールを知らないブラウザでは、CSS が届いたらすぐ出す（R1）', () => {
    Reflect.deleteProperty(HTMLScriptElement.prototype, 'noModule');
    open(editConfig, false);
    // <link> がそろう前に、ページに直接書いた <style> の load が届いても出さない
    const [css] = links();
    css?.remove();
    start().dispatchEvent(new Event('load'));
    if (css) document.head.append(css);
    expect(boxes()).toHaveLength(0);
    // DOMContentLoaded は CSS を待たないので、届く途中の CSS を無いものと数えない
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(boxes()).toHaveLength(0);
    // 画像などを待たず、CSS が届いたところで出す
    cssArrives(true);
    links()[0]?.dispatchEvent(new Event('load'));
    expect(shown()).toEqual([FAILED]);
    expect(boxes()[0]?.className).toBe('load-trouble');
  });

  it('ES モジュールを知らないブラウザでは、「お待ちください」を出さない（R1）', () => {
    Reflect.deleteProperty(HTMLScriptElement.prototype, 'noModule');
    open();
    vi.advanceTimersByTime(8000);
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
    expect(role()).toBe('alert');
    expect(document.documentElement.classList.contains('load-failed')).toBe(false);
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
    programError(OURS);
    go().disabled = false;
    await settle();
    expect(boxes()).toHaveLength(0);
    expect(document.documentElement.classList.contains('load-failed')).toBe(false);
  });

  it('押せるようになった後は、開始の途中でまた押せなくなっても、例外が出ても、出さない（R5）', async () => {
    open();
    go().disabled = false;
    await settle();
    go().disabled = true;
    vi.advanceTimersByTime(8000);
    programError(OURS);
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

  it.each([
    ['ほかの場所の script', 'https://example.com/ar360.js'],
    ['同じ場所の、AR のものでない script', 'http://localhost:3000/tag.js'],
    [
      '画像トラッキングのエンジン（失敗は開始ボタンを押したときに案内する）',
      'http://localhost:3000/xr.js',
    ],
    ['どこから来たか分からない例外', ''],
    ['ページに直接書き足された script', 'http://localhost:3000/'],
  ])('%s の例外では出さない（R1）', (_name, filename) => {
    open(itConfig);
    programError(filename);
    expect(boxes()).toHaveLength(0);
  });

  it.each([
    [
      editConfig,
      "The requested module './ar360.js?v=0123456789' does not provide an export named 'startAr360'",
    ],
    [editConfig, "The requested module './ar360.js' does not provide an export named 'startAr360'"],
    [itConfig, "Importing binding name 'startImageTracking' is not found."],
    [editConfig, "SyntaxError: Importing binding name 'createShape' is not found.", ''],
    [editConfig, "SyntaxError: Indirectly exported binding name 'Mesh' is not found.", ''],
  ])(
    'プログラムが空・文の切れ目で途切れて、読む名前が無いときも出す（R1）',
    (config, message, from = 'http://localhost:3000/?shop=2') => {
      window.history.replaceState(null, '', '/?shop=2');
      open(config);
      programError(from, message);
      expect(shown()).toEqual([FAILED]);
      window.history.replaceState(null, '', '/');
    },
  );

  it('置いた先のサイトが足した module の読む名前が無くても、出さない（R1）', () => {
    open();
    programError(
      'http://localhost:3000/',
      "The requested module 'https://example.com/tag.js' does not provide an export named 'track'",
    );
    expect(boxes()).toHaveLength(0);
  });

  it('置いた先のサイトが足した CSS や module が読めなくても、出さない（R1）', async () => {
    open();
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://example.com/banner.css';
    const tag = document.createElement('script');
    tag.type = 'module';
    tag.src = 'https://example.com/tag.js';
    // 足した module が、その中で読むファイルの失敗を受け取ることもある
    const inline = document.createElement('script');
    inline.type = 'module';
    document.head.append(css);
    start().append(tag, inline);
    css.dispatchEvent(new Event('error'));
    tag.dispatchEvent(new Event('error'));
    inline.dispatchEvent(new Event('error'));
    expect(boxes()).toHaveLength(0);
    // 読めないままの CSS があっても、開始ボタンが押せれば見張りを終える
    go().disabled = false;
    await settle();
    vi.advanceTimersByTime(8000);
    expect(boxes()).toHaveLength(0);
  });

  it('失敗が続けて届いても案内を作り直さない（「開き直す」のフォーカスを外さない）', () => {
    open();
    failModule();
    const button = document.querySelector<HTMLButtonElement>('.load-trouble button');
    button?.focus();
    programError(OURS);
    expect(boxes()).toHaveLength(1);
    expect(document.activeElement).toBe(button);
  });

  it('CSS が 8 秒たっても届かないと、待つのをやめて（<link> を外して）、案内を画面全体に出す（R1）', async () => {
    open(editConfig, false);
    go().disabled = false;
    await settle();
    vi.advanceTimersByTime(7999);
    expect(boxes()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(shown()).toEqual([FAILED]);
    expect(boxes()[0]?.className).toBe('load-trouble load-trouble-bare');
    expect(links()).toHaveLength(0);
    // 見た目が無いままなので、この後に開始ボタンの状態が変わっても消さない
    go().disabled = true;
    go().disabled = false;
    await settle();
    expect(boxes()).toHaveLength(1);
  });

  it('CSS の通信が失敗したら、すぐに案内を画面全体に出す（R1）', () => {
    // Chrome は、通信が失敗した CSS にも空の sheet を付ける
    open(editConfig, true);
    links()[0]?.dispatchEvent(new Event('error'));
    expect(shown()).toEqual([FAILED]);
    expect(boxes()[0]?.className).toBe('load-trouble load-trouble-bare');
    expect(links()).toHaveLength(0);
  });

  it('案内を出した後に CSS の失敗が届いたら、同じ案内を画面全体に広げる（R1）', () => {
    open();
    failModule();
    const [box] = boxes();
    links()[0]?.dispatchEvent(new Event('error'));
    expect(boxes()).toEqual([box]);
    expect(box?.className).toBe('load-trouble load-trouble-bare');
  });

  it('CSS が 8 秒より前に届けば、開始ボタンが押せるときは案内を出さない（R5）', async () => {
    open(editConfig, false);
    go().disabled = false;
    await settle();
    cssArrives(true);
    vi.advanceTimersByTime(8000);
    expect(boxes()).toHaveLength(0);
  });

  it('CSS を待つ間も動くよう、見張りを CSS より前に置く（R2）', () => {
    for (const config of [editConfig, itConfig]) {
      const html = renderArPage(config);
      expect(html.indexOf('load-trouble')).toBeGreaterThan(0);
      expect(html.indexOf('</script>')).toBeLessThan(html.indexOf('<link rel="stylesheet"'));
    }
  });

  it('編集画面のプレビューには付けない（R6）', () => {
    const parts = { base: '/ar/p1/', mode: 'parts', selected: null, gizmo: 'translate' } as const;
    const pages = [
      renderArPage(editConfig, { ...editor, mode: 'lp' }),
      renderArPage(editConfig, { ...editor, mode: 'scene' }),
      renderArPage(itConfig, { ...editor, mode: 'lp' }),
      renderImageTrackingPage(itConfig, { ...parts, orbit: null, still: true, revision: 0 }),
    ];
    for (const html of pages) expect(html).not.toContain('load-trouble');
  });

  it('版の付いた URL のファイル（ar-page-file-versions.md）の失敗でも出す', async () => {
    open();
    programError(`${OURS}?v=0123456789`);
    await settle();
    expect(shown()).toEqual([FAILED]);
  });

  it('CSS が無いときは、覆った後ろの LP をキーボードでも操作できないようにする（R4）', async () => {
    open(editConfig, false);
    links()[0]?.dispatchEvent(new Event('error'));
    await settle();
    expect(document.documentElement.classList.contains('load-bare')).toBe(true);
    expect(renderArPage(editConfig)).toContain('.load-bare body { visibility: hidden; }');
  });

  it('プログラムだけが読めないときは、LP を読めるままにする（R4）', async () => {
    open();
    programError(OURS);
    await settle();
    expect(document.documentElement.classList.contains('load-bare')).toBe(false);
  });

  it('版の付いた URL の CSS が届かなくても出す', async () => {
    open(editConfig, false);
    const [link] = links();
    (link as HTMLLinkElement).href += '?v=0123456789';
    link?.dispatchEvent(new Event('error'));
    await settle();
    expect(shown()).toEqual([FAILED]);
  });
});
