import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepScreenAwake } from '../../../runtime/wake-lock.js';

const request = vi.fn();
let listeners: AbortController;

function setWakeLock(value: unknown) {
  Object.defineProperty(navigator, 'wakeLock', { value, configurable: true });
}

function show(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  request.mockReset().mockResolvedValue({});
  setWakeLock({ request });
  // 前のテストで足したイベントの受け取りが残らないようにする
  listeners = new AbortController();
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (type: string, fn: EventListenerOrEventListenerObject) =>
      add(type, fn, { signal: listeners.signal }),
  );
});
afterEach(() => {
  listeners.abort();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('keepScreenAwake（体験中は画面を暗くしない）', () => {
  it('呼ぶとすぐに 1 回、画面を点けたままにするよう頼む', () => {
    keepScreenAwake();
    expect(request.mock.calls).toEqual([['screen']]);
  });

  it('タブを隠したときは頼まず、戻ったときにもう一度頼む', () => {
    keepScreenAwake();
    show('hidden');
    expect(request).toHaveBeenCalledTimes(1);
    show('visible');
    expect(request.mock.calls).toEqual([['screen'], ['screen']]);
  });

  it('断られても例外を外へ出さず、理由を残し、戻ったときにもう一度頼む', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refused = new DOMException('low battery', 'NotAllowedError');
    request.mockRejectedValueOnce(refused);
    keepScreenAwake();
    await vi.waitFor(() => expect(warn.mock.calls).toEqual([[refused]]));
    show('hidden');
    show('visible');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('この機能の無いブラウザ・HTTPS でないページでは何もしない', () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    expect(() => keepScreenAwake()).not.toThrow();
    expect(() => show('visible')).not.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
