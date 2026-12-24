import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyUrl, startLpShare } from '../../../runtime/lp-share.js';

const share = vi.fn();
const writeText = vi.fn();
const scrollIntoView = vi.fn();

function setNavigator(key: 'share' | 'clipboard', value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true });
}

/** 共有・コピーの結果が届くまで待つ */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const button = (i = 0) => document.querySelectorAll('button')[i] as HTMLButtonElement;
const note = (i = 0) => document.querySelectorAll('[role="status"]')[i]?.textContent;
const refusal = (name: string) => new DOMException('refused', name);

beforeEach(() => {
  document.title = '夜の森';
  document.body.innerHTML =
    '<div class="lp-share"><button type="button" disabled>友だちに教える</button><p role="status"></p></div>'.repeat(
      2,
    );
  window.history.replaceState(null, '', '/ar/p1/?shop=2');
  share.mockReset().mockResolvedValue(undefined);
  writeText.mockReset().mockResolvedValue(undefined);
  setNavigator('share', share);
  setNavigator('clipboard', { writeText });
  scrollIntoView.mockReset();
  // jsdom には無い
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

const url = () => `${window.location.origin}/ar/p1/?shop=2`;

describe('startLpShare（LP の共有ボタン）', () => {
  it('ボタンを押せるようにし、押すとタイトルとページの URL を共有シートに渡す', async () => {
    expect(button().disabled).toBe(true);
    startLpShare();
    expect([button(0).disabled, button(1).disabled]).toEqual([false, false]);
    expect(share).not.toHaveBeenCalled();
    button().click();
    // 押した直後でないとブラウザが断るので、何も待たずに呼ぶ
    expect(share.mock.calls).toEqual([[{ title: '夜の森', url: url() }]]);
    await settle();
    expect(note()).toBe('');
    expect(writeText).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it.each(['AbortError', 'InvalidStateError'])(
    '共有シートを閉じた・もう開いている（%s）ときは何もせず、もう一度押せる',
    async (name) => {
      share.mockRejectedValueOnce(refusal(name));
      startLpShare();
      button().click();
      await settle();
      expect(note()).toBe('');
      expect(writeText).not.toHaveBeenCalled();
      button().click();
      expect(share).toHaveBeenCalledTimes(2);
    },
  );

  it('共有シートが開いている間にもう一度押しても、案内を出さず URL も写さない', async () => {
    let closeSheet = (_: unknown) => {};
    share
      .mockImplementationOnce(() => new Promise((_, reject) => (closeSheet = reject)))
      .mockRejectedValueOnce(refusal('InvalidStateError'));
    startLpShare();
    button().click();
    button().click();
    await settle();
    expect(share).toHaveBeenCalledTimes(2);
    expect(note()).toBe('');
    closeSheet(refusal('AbortError'));
    await settle();
    expect(note()).toBe('');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('共有シートの無いブラウザでは URL を写し、押したボタンの下だけに伝える', async () => {
    setNavigator('share', undefined);
    startLpShare();
    button(1).click();
    await settle();
    expect(writeText.mock.calls).toEqual([[url()]]);
    expect([note(0), note(1)]).toEqual(['', 'URLをコピーしました']);
    // 長い LP の下の端で押しても案内に気づけるよう、見える所まで動かす（決定 9）
    expect(scrollIntoView.mock.calls).toEqual([[{ block: 'nearest' }]]);
    expect(scrollIntoView.mock.contexts).toEqual([document.querySelectorAll('[role="status"]')[1]]);
  });

  it('共有シートを断られたら、理由を残して URL を写す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refused = refusal('NotAllowedError');
    share.mockRejectedValueOnce(refused);
    startLpShare();
    button().click();
    await settle();
    expect(warn.mock.calls).toEqual([[refused]]);
    expect(writeText.mock.calls).toEqual([[url()]]);
    expect(note()).toBe('URLをコピーしました');
  });

  it('写せないとき（HTTPS でないページ）は URL を出す', async () => {
    setNavigator('share', undefined);
    setNavigator('clipboard', undefined);
    startLpShare();
    button().click();
    await settle();
    expect(note()).toBe(`このURLを送ってください: ${url()}`);
  });

  it('写すのを断られたときも、理由を残して URL を出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refused = refusal('NotAllowedError');
    setNavigator('share', undefined);
    writeText.mockRejectedValueOnce(refused);
    startLpShare();
    button().click();
    await settle();
    expect(warn.mock.calls).toEqual([[refused]]);
    expect(note()).toBe(`このURLを送ってください: ${url()}`);
    // 次に押して写せたら、案内を入れ替える
    button().click();
    await settle();
    expect(note()).toBe('URLをコピーしました');
  });

  it('前の案内は、次に押して共有シートを開けたら消す', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    share.mockRejectedValueOnce(refusal('NotAllowedError'));
    startLpShare();
    button().click();
    await settle();
    expect(note()).toBe('URLをコピーしました');
    button().click();
    await settle();
    expect(note()).toBe('');
  });

  it('共有ボタンの無いページでは何もしない', () => {
    document.body.innerHTML = '<button id="go" disabled>始める</button>';
    startLpShare();
    expect(button().disabled).toBe(true);
  });
});

it('copyUrl の名前で、渡した文字をコピーできる（前の版の ar360.js・start-trouble.js がこの名前で読み込む）', async () => {
  expect(await copyUrl('AKI-2026')).toBe(true);
  expect(writeText).toHaveBeenCalledExactlyOnceWith('AKI-2026');
});
