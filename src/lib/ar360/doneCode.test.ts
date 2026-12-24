import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDoneCode } from '../../../runtime/ar360.js';

const writeText = vi.fn();
const resized = vi.fn();
const scrollIntoView = vi.fn();
const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const note = () => document.getElementById('doneCopied') as HTMLElement;
const press = async () => {
  (document.getElementById('doneCopy') as HTMLElement).click();
  await settle();
};
const FAILED = 'コピーできませんでした。コードを長押ししてコピーしてください';

beforeEach(() => {
  document.body.innerHTML =
    '<div class="done-code"><strong id="doneCode">AKI-2026</strong><button id="doneCopy" type="button">コピー</button><p id="doneCopied" role="status"></p></div>';
  writeText.mockReset().mockResolvedValue(undefined);
  resized.mockReset();
  scrollIntoView.mockReset();
  setClipboard({ writeText });
  // jsdom には無い
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('startDoneCode（クリアのカードのコード。docs/specs/find-game-clear-code.md）', () => {
  it('「コピー」でコードだけをコピーし、コピーしたことを出す（R3）', async () => {
    startDoneCode(resized);
    await press();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('AKI-2026');
    expect(note().textContent).toBe('コピーしました');
    expect(window.getSelection()?.toString()).toBe('');
    // 案内が出てカードの中身が伸びたら、収め直してから見える所へ動かす
    expect(resized).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts).toEqual([note()]);
    expect(resized.mock.invocationCallOrder[0]).toBeLessThan(
      scrollIntoView.mock.invocationCallOrder[0] as number,
    );
  });

  it('クリップボードの無いページでは、コードを選んで長押しを案内する（R4）', async () => {
    setClipboard(undefined);
    startDoneCode(resized);
    await press();
    expect(window.getSelection()?.toString()).toBe('AKI-2026');
    expect(note().textContent).toBe(FAILED);
  });

  it('コピーを断られても、コードを選んで長押しを案内する（R4）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refused = new DOMException('refused', 'NotAllowedError');
    writeText.mockRejectedValue(refused);
    startDoneCode(resized);
    await press();
    expect(window.getSelection()?.toString()).toBe('AKI-2026');
    expect(note().textContent).toBe(FAILED);
    expect(warn).toHaveBeenCalledExactlyOnceWith(refused);
  });

  it('返した関数で、前の案内を消せる（R5）', async () => {
    const clearNote = startDoneCode(resized);
    await press();
    clearNote();
    expect(note().textContent).toBe('');
  });

  it('コードの無いカードでは何もしない', () => {
    document.body.innerHTML = '';
    const clearNote = startDoneCode(resized);
    expect(clearNote).not.toThrow();
  });
});
