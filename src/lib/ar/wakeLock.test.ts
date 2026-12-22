import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepScreenAwake } from '../../../runtime/wake-lock.js';

const request = vi.fn();
let listeners: AbortController;
type Lock = { released: boolean; release: () => Promise<void> };
let locks: Lock[] = [];

/** ブラウザが返す、点けたままにしている間の印。隠れたり release したりすると released が true になる */
function makeLock(): Lock {
  const lock: Lock = {
    released: false,
    release: vi.fn(async () => {
      lock.released = true;
    }),
  };
  locks.push(lock);
  return lock;
}

/** request の結果が届くまで待つ */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 指を離す。見回しのドラッグや、canvas を押したときの iOS の Safari では click が出ないので、pointerup だけを出す */
function tapScreen() {
  document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
}

function setWakeLock(value: unknown) {
  Object.defineProperty(navigator, 'wakeLock', { value, configurable: true });
}

function show(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  // 隠れると、ブラウザが必ず外す
  if (state === 'hidden') for (const lock of locks) lock.released = true;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  locks = [];
  request.mockReset().mockImplementation(async () => makeLock());
  setWakeLock({ request });
  // 前のテストで足したイベントの受け取りが残らないようにする
  listeners = new AbortController();
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (type: string, fn: EventListenerOrEventListenerObject, options?: unknown) =>
      add(type, fn, { ...(options as AddEventListenerOptions), signal: listeners.signal }),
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

  it('タブを隠したときは頼まず、戻ったときにもう一度頼む', async () => {
    keepScreenAwake();
    await settle();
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
    await settle();
    expect(warn.mock.calls).toEqual([[refused]]);
    show('hidden');
    show('visible');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('断られたら、次に画面を押したときにもう一度頼む（Safari は押した直後でないと断るため）', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    request.mockRejectedValueOnce(new DOMException('no activation', 'NotAllowedError'));
    keepScreenAwake();
    await settle();
    tapScreen();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    // 点けたままにできたら、押しても頼まない
    tapScreen();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('点けたままにできている間は、画面を押しても頼まない', async () => {
    keepScreenAwake();
    await settle();
    tapScreen();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('断られた後、戻ったときに点けられたら、画面を押しても重ねて頼まない', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    request.mockRejectedValueOnce(new DOMException('no activation', 'NotAllowedError'));
    keepScreenAwake();
    await settle();
    show('visible');
    await settle();
    tapScreen();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('やめると外し、その後は戻っても押しても頼まない', async () => {
    const stop = keepScreenAwake();
    await settle();
    stop();
    expect(locks[0]?.release).toHaveBeenCalledTimes(1);
    show('hidden');
    show('visible');
    tapScreen();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('頼んだ結果が届く前にやめたら、届いた時点で外す', async () => {
    const stop = keepScreenAwake();
    stop();
    await settle();
    expect(locks[0]?.release).toHaveBeenCalledTimes(1);
  });

  it('結果を待つ間に戻ってきても重ねて頼まず、やめたら 1 つも残らない', async () => {
    const stop = keepScreenAwake();
    show('visible');
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    stop();
    expect(locks.every((lock) => lock.released)).toBe(true);
  });

  it('電池などの理由でブラウザが外したときは、画面を押しても頼まず、戻ったときに頼む', async () => {
    keepScreenAwake();
    await settle();
    for (const lock of locks) lock.released = true;
    tapScreen();
    expect(request).toHaveBeenCalledTimes(1);
    show('visible');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['断りが届いた', () => Promise.reject(new DOMException('hidden', 'InvalidStateError'))],
    ['もう外された印が届いた', async () => ({ ...makeLock(), released: true })],
  ])('結果を待つ間に隠れて戻り、その後で%sら、もう一度頼む', async (_, late) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let arrive = () => {};
    request.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        arrive = resolve;
      });
      return late();
    });
    keepScreenAwake();
    show('hidden');
    show('visible');
    arrive();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('続けて断られても、画面を押すたびに 1 回ずつ頼み、そのたびに理由を残す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    request.mockRejectedValue(new DOMException('low battery', 'NotAllowedError'));
    keepScreenAwake();
    await settle();
    for (const times of [2, 3]) {
      tapScreen();
      await settle();
      expect(request).toHaveBeenCalledTimes(times);
      expect(warn).toHaveBeenCalledTimes(times);
    }
  });

  it('外すのに失敗しても例外を外へ出さず、理由を残す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = new Error('release failed');
    const stop = keepScreenAwake();
    await settle();
    vi.mocked((locks[0] as Lock).release).mockRejectedValueOnce(failed);
    stop();
    await settle();
    expect(warn.mock.calls).toEqual([[failed]]);
  });

  it('断られる前にやめたら、画面を押しても頼まない', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    request.mockRejectedValueOnce(new DOMException('no activation', 'NotAllowedError'));
    keepScreenAwake()();
    await settle();
    tapScreen();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('この機能の無いブラウザ・HTTPS でないページでは何もしない', () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    expect(() => keepScreenAwake()()).not.toThrow();
    expect(() => show('visible')).not.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
