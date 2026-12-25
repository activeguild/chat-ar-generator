import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startImageTracking } from '../../../runtime/image-tracking.js';
import { createStartWait } from '../../../runtime/start-wait.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { renderImageTrackingPage } from '../imageTracking/page';

const slot = () => document.getElementById('startWait') as HTMLElement;
const lines = () =>
  [...slot().querySelectorAll<HTMLElement>('p')].filter((p) => !p.hidden).map((p) => p.textContent);

const ENGINE = ['AR を準備しています', '電波の弱い場所では、少し時間がかかります'];
const ALLOW = ['カメラを準備しています', '確認が出たら、「許可」を選んでください'];
const CAMERA = ['カメラを準備しています'];

afterEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
});

describe('createStartWait（準備中の案内）', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="startWait" role="status"></div>';
  });

  it('いましていることと、次にすることを順に出し、終わったら消す', () => {
    const wait = createStartWait(slot());
    expect(slot().childElementCount).toBe(0);
    wait.show('engine');
    expect(lines()).toEqual(ENGINE);
    wait.show('allow');
    expect(lines()).toEqual(ALLOW);
    wait.show('camera');
    expect(lines()).toEqual(CAMERA);
    wait.end();
    expect(slot().childElementCount).toBe(0);
  });

  it('文が替わっても、輪は回り始めからやり直さない', () => {
    const wait = createStartWait(slot());
    wait.show('engine');
    const ring = slot().querySelector('i');
    wait.show('allow');
    expect(ring).not.toBeNull();
    expect(slot().querySelector('i')).toBe(ring);
  });

  describe('待っても進まないとき（R8）', () => {
    const LATE_ALLOW = [
      'カメラを準備しています',
      '確認が出ないときは、開き直すか、Safari や Chrome で開いてください',
    ];
    const LATE_CAMERA = [
      'カメラの映像が届いていません',
      'ほかのアプリがカメラを使っていたら、閉じてから開き直してください',
    ];
    const again = () => slot().querySelector('button');
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ['allow', 15_000, ALLOW, LATE_ALLOW],
      ['camera', 8000, CAMERA, LATE_CAMERA],
    ] as const)('%s は %i ミリ秒で、理由と「開き直す」に替わる', (step, ms, before, after) => {
      const reload = vi.fn();
      const wait = createStartWait(slot(), { reload });
      wait.show(step);
      const ring = slot().querySelector('i');
      vi.advanceTimersByTime(ms - 1);
      expect(lines()).toEqual(before);
      expect(again()?.hidden).toBe(true);
      vi.advanceTimersByTime(1);
      expect(lines()).toEqual(after);
      // 狭い画面で、語の途中で折り返さない
      expect([...slot().querySelectorAll('p > span')].length).toBeGreaterThan(1);
      expect(slot().querySelector('i')).toBe(ring);
      expect(again()?.hidden).toBe(false);
      expect(again()?.textContent).toBe('開き直す');
      again()?.click();
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('次へ進んだら元の文に戻し、待つ長さを数え直す', () => {
      const wait = createStartWait(slot());
      wait.show('allow');
      vi.advanceTimersByTime(15_000);
      wait.show('camera');
      expect(lines()).toEqual(CAMERA);
      expect(again()?.hidden).toBe(true);
      vi.advanceTimersByTime(7999);
      expect(lines()).toEqual(CAMERA);
      vi.advanceTimersByTime(1);
      expect(lines()).toEqual(LATE_CAMERA);
    });

    it('エンジンを読んでいる間は替えない（時間切れは理由のカードが出る）', () => {
      const wait = createStartWait(slot());
      wait.show('engine');
      vi.advanceTimersByTime(60_000);
      expect(lines()).toEqual(ENGINE);
    });

    it('終わったら、後から何も出さない', () => {
      const wait = createStartWait(slot());
      wait.show('camera');
      wait.end();
      vi.advanceTimersByTime(60_000);
      expect(slot().childElementCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('終わった後は、もう出さない', () => {
    const wait = createStartWait(slot());
    wait.end();
    wait.show('allow');
    expect(slot().childElementCount).toBe(0);
  });

  it('出す場所の無いページ（前に書き出した index.html）でも、例外にしない', () => {
    const wait = createStartWait(null);
    expect(() => {
      wait.show('engine');
      wait.end();
    }).not.toThrow();
  });
});

describe('画像トラッキングのページ', () => {
  type Module = {
    name?: string;
    onCameraStatusChange?: (event: { status: string; reason?: string }) => void;
    onException?: (error: Error) => void;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const guide = () => document.getElementById('guide') as HTMLElement;
  const trouble = () => document.querySelector('.trouble h2')?.textContent;
  const engineScript = () => document.head.querySelector('script[src="./xr.js"]');
  let modules: Module[];

  /** 使う形だけをまねた three.js。どの値を読んでも、呼んでも、作っても、また同じものが返る */
  const anything = (): unknown => {
    const target = function anythingTarget() {};
    const proxy: unknown = new Proxy(target, {
      get: (_, key) => {
        if (key === Symbol.toPrimitive) return () => 0;
        if (key === Symbol.iterator) return [][Symbol.iterator];
        return key === 'then' ? undefined : proxy;
      },
      set: () => true,
      apply: () => proxy,
      construct: () => proxy as object,
    });
    return proxy;
  };
  const xr8 = () => ({
    GlTextureRenderer: { pipelineModule: () => ({}) },
    XrController: { pipelineModule: () => ({}), configure: vi.fn() },
    addCameraPipelineModules: (added: Module[]) => {
      modules = added;
    },
    run: vi.fn(),
  });
  const tell = (status: string, reason?: string) =>
    modules.at(-1)?.onCameraStatusChange?.({ status, reason });
  const arrive = async () => {
    Object.assign(window, { XR8: xr8() });
    window.dispatchEvent(new Event('xrloaded'));
    await settle();
  };

  async function open({ target = true, search = '' } = {}) {
    window.history.replaceState(null, '', `/ar/p1/${search}`);
    const config = { ...itConfig, parts: [] };
    const html = renderImageTrackingPage(config);
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        target
          ? Response.json({ properties: { originalWidth: 480, originalHeight: 640 } })
          : new Response('', { status: 404 }),
      ),
    );
    startImageTracking(anything(), config);
    await settle();
  }
  const press = async () => {
    (document.getElementById('go') as HTMLButtonElement).click();
    await settle();
  };

  beforeEach(() => {
    modules = [];
    window.matchMedia = vi.fn(() => ({ matches: false })) as never;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(anything as never);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    engineScript()?.remove();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(window, 'matchMedia');
    Reflect.deleteProperty(window, 'XR8');
  });

  it('開始ボタンを押してから映像が届くまで、していることを出し、届いたらかざす案内に替わる', async () => {
    await open();
    expect(lines()).toEqual([]);
    await press();
    expect(lines()).toEqual(ENGINE);
    await arrive();
    expect(lines()).toEqual(ENGINE);
    tell('requesting');
    expect(lines()).toEqual(ALLOW);
    tell('hasStream');
    expect(lines()).toEqual(CAMERA);
    expect(guide().hidden).toBe(true);
    tell('hasVideo');
    expect(lines()).toEqual([]);
    expect(guide().hidden).toBe(false);
    // 別のアプリから戻って、カメラを開き直したとき
    tell('requesting');
    tell('hasStream');
    expect(lines()).toEqual([]);
  });

  it.each([
    ['failed', 'DENY_CAMERA', 'カメラを使えません'],
    ['failed', 'NO_CAMERA', 'カメラが見つかりません'],
  ])('カメラを使えない（%s・%s）と、理由だけを残す', async (status, reason, heading) => {
    await open();
    await press();
    await arrive();
    tell('requesting');
    tell(status, reason);
    expect(lines()).toEqual([]);
    expect(trouble()).toBe(heading);
  });

  it.each([
    ['映像が届くと、かざす案内に替わる', 'hasVideo', undefined, undefined, false],
    ['断られると、理由だけを残す', 'failed', 'DENY_CAMERA', 'カメラを使えません', true],
  ])('「開き直す」を出した後に%s（R8）', async (_, status, reason, heading, guideHidden) => {
    await open();
    await press();
    await arrive();
    vi.useFakeTimers();
    try {
      tell('requesting');
      tell('hasStream');
      vi.advanceTimersByTime(8000);
      expect(lines()[0]).toBe('カメラの映像が届いていません');
      tell(status, reason);
      vi.advanceTimersByTime(60_000);
    } finally {
      vi.useRealTimers();
    }
    expect(slot().childElementCount).toBe(0);
    expect(trouble()).toBe(heading);
    expect(guide().hidden).toBe(guideHidden);
  });

  it('エンジンを読めないと、理由だけを残す', async () => {
    await open();
    await press();
    engineScript()?.dispatchEvent(new Event('error'));
    await settle();
    expect(lines()).toEqual([]);
    expect(trouble()).toBe('AR のデータを読み込めませんでした');
  });

  it('エンジンが届かないまま 10 秒たつと、理由だけを残し、遅れて届いた知らせでは何も出さない', async () => {
    await open();
    vi.useFakeTimers();
    try {
      (document.getElementById('go') as HTMLButtonElement).click();
      await vi.advanceTimersByTimeAsync(9999);
      expect(lines()).toEqual(ENGINE);
      expect(trouble()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
    } finally {
      vi.useRealTimers();
    }
    expect(lines()).toEqual([]);
    expect(trouble()).toBe('AR のデータを読み込めませんでした');
  });

  it('映像の前にエンジンが止まる（PC など）と理由だけを残し、遅れて届いた映像でも変わらない', async () => {
    await open();
    await press();
    await arrive();
    modules.at(-1)?.onException?.(new Error('No valid session manager'));
    expect(lines()).toEqual([]);
    expect(trouble()).toBe('この端末・ブラウザでは使えません');
    for (const status of ['requesting', 'hasStream', 'hasVideo']) tell(status);
    expect(lines()).toEqual([]);
    expect(guide().hidden).toBe(true);
  });

  it.each(['top', 'bottom'] as const)(
    '読み上げに伝わる場所で、音のボタン（%s）を避ける',
    (sound) => {
      document.body.innerHTML = renderImageTrackingPage({ ...itConfig, ui: { sound } });
      expect(slot().getAttribute('role')).toBe('status');
      expect(slot().className).toBe(`sound-${sound}`);
    },
  );

  it('チャット画面のプレビューでは出さない', async () => {
    await open({ search: '?mode=experience' });
    expect(document.body.classList.contains('desk')).toBe(true);
    expect(lines()).toEqual([]);
    document.body.className = '';
  });

  it('画像のデータが無い・カメラの機能が無いときは、準備の文を出さずに理由を出す', async () => {
    await open({ target: false });
    await press();
    expect(lines()).toEqual([]);
    expect(trouble()).toBe('AR のデータを読み込めませんでした');

    engineScript()?.remove();
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    await open();
    await press();
    expect(lines()).toEqual([]);
    expect(trouble()).toBe('このブラウザではカメラを使えません');
  });
});
