import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDoneShare } from '../../../runtime/ar360.js';

const share = vi.fn();
const writeText = vi.fn();
const resized = vi.fn();
const scrollIntoView = vi.fn();
const setNavigator = (key: 'share' | 'clipboard', value: unknown) =>
  Object.defineProperty(navigator, key, { value, configurable: true });
const note = () => document.getElementById('doneShared') as HTMLElement;
const press = async () => {
  (document.getElementById('doneShare') as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
};
const url = () => `${window.location.origin}/ar/p1/?shop=2`;

beforeEach(() => {
  document.title = '夜の森';
  document.body.innerHTML =
    '<p id="doneShared" role="status"></p><button id="doneShare" type="button">友だちに教える</button>';
  window.history.replaceState(null, '', '/ar/p1/?shop=2');
  share.mockReset().mockResolvedValue(undefined);
  writeText.mockReset().mockResolvedValue(undefined);
  resized.mockReset();
  scrollIntoView.mockReset();
  setNavigator('share', share);
  setNavigator('clipboard', { writeText });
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

describe('startDoneShare（クリアのカードから送る。docs/specs/find-game-clear-share.md）', () => {
  it('ページのタイトルと URL を共有シートに渡し、案内は出さない（R2）', async () => {
    startDoneShare(resized);
    await press();
    expect(share.mock.calls).toEqual([[{ title: '夜の森', url: url() }]]);
    expect(note().textContent).toBe('');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('共有シートを閉じただけなら何も出さず、もう一度押せる（R2）', async () => {
    share.mockRejectedValueOnce(new DOMException('closed', 'AbortError'));
    startDoneShare(resized);
    await press();
    expect(note().textContent).toBe('');
    expect(writeText).not.toHaveBeenCalled();
    await press();
    expect(share).toHaveBeenCalledTimes(2);
  });

  it('共有シートが無ければ URL をコピーし、カードを収め直してから案内を見える所へ動かす（R3）', async () => {
    setNavigator('share', undefined);
    const heights: (string | null)[] = [];
    resized.mockImplementation(() => heights.push(note().textContent));
    startDoneShare(resized);
    await press();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(url());
    expect(note().textContent).toBe('URLをコピーしました');
    // 前の案内を消したときと、新しい案内を入れたとき
    expect(heights).toEqual(['', 'URLをコピーしました']);
    expect(scrollIntoView.mock.contexts).toEqual([note()]);
    expect(resized.mock.invocationCallOrder[1]).toBeLessThan(
      scrollIntoView.mock.invocationCallOrder[0] as number,
    );
  });

  it('コピーもできなければ、URL を文で出す（R3）', async () => {
    setNavigator('share', undefined);
    setNavigator('clipboard', undefined);
    startDoneShare(resized);
    await press();
    expect(note().textContent).toBe(`このURLを送ってください: ${url()}`);
  });

  it('返した関数で、前の案内を消せる（R4）', async () => {
    setNavigator('share', undefined);
    const clearNote = startDoneShare(resized);
    await press();
    clearNote();
    expect(note().textContent).toBe('');
  });

  it('共有ボタンの無いカードでは何もしない（R5）', () => {
    document.body.innerHTML = '';
    expect(startDoneShare(resized)).not.toThrow();
  });
});
