import QRCode from 'qrcode';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canOpenOnPhone, startOpenOnPhone } from '../../../runtime/open-on-phone.js';

const load = vi.fn();
const PC = '(hover: hover) and (pointer: fine)';

function setPointer(pc: boolean) {
  window.matchMedia = vi.fn((query: string) => ({ matches: pc && query === PC })) as never;
}
const card = () => document.querySelector('.lp-phone');

beforeEach(() => {
  document.body.innerHTML =
    '<div id="start"><div class="intro"><button id="go" disabled>始める</button><p class="small">使い方</p></div></div>';
  load.mockReset().mockResolvedValue({ default: QRCode });
  setPointer(true);
});
afterEach(() => {
  document.body.innerHTML = '';
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('canOpenOnPhone（スマホで開ける URL か）', () => {
  it.each([
    'https://example.com/ar/?shop=2#a',
    'https://192.168.1.5:3001/ar/p1/',
    'https://localhost.example.com/',
    'https://127.example.com/',
  ])('%s は QR コードを出す', (url) => {
    expect(canOpenOnPhone(new URL(url))).toBe(true);
  });

  it.each([
    'http://example.com/ar/',
    'http://192.168.1.5:3001/ar/p1/',
    'file:///tmp/index.html',
    'https://localhost:3001/ar/p1/',
    'https://ar.localhost/',
    'https://127.0.0.1/',
    'https://127.1.2.3/',
    'https://[::1]:3001/',
  ])('%s は出さない', (url) => {
    expect(canOpenOnPhone(new URL(url))).toBe(false);
  });

  it('230 文字の URL までは出し、231 文字からは出さない', () => {
    const url = (length: number) => new URL('https://example.com/'.padEnd(length, 'a'));
    expect(url(230).href).toHaveLength(230);
    expect([canOpenOnPhone(url(230)), canOpenOnPhone(url(231))]).toEqual([true, false]);
  });
});

describe('startOpenOnPhone（PC で開いた人に出す QR コード）', () => {
  const url = 'https://example.com/ar/p1/?shop=2#a';

  /** 出ている QR コードの絵を、マスの並び（1 が黒）に戻す */
  function drawnCells() {
    const svg = document.querySelector('.lp-phone svg') as SVGElement;
    const size = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
    const cells = Array.from({ length: size }, () => Array<number>(size).fill(0));
    const runs = svg.querySelector('path')?.getAttribute('d') ?? '';
    for (const [, x, y, run] of runs.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(run); i++) (cells[Number(y)] as number[])[Number(x) + i] = 1;
    }
    return cells;
  }

  it('LP の最後に、ページの URL の QR コードと案内を出す', async () => {
    await startOpenOnPhone({ url: new URL(url), load });
    expect(document.querySelector('.intro')?.lastElementChild).toBe(card());
    expect(document.querySelectorAll('.lp-phone p')[0]?.textContent).toBe('スマホで体験できます');
    expect(document.querySelectorAll('.lp-phone p')[1]?.textContent).toBe(
      'スマホのカメラで QR コードを読み取ると、このページが開きます',
    );
    const svg = document.querySelector('.lp-phone svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('このページを開く QR コード');
  });

  it('QR コードの中身は ? と # まで同じ URL で、まわりに 4 マスの余白がある', async () => {
    await startOpenOnPhone({ url: new URL(url), load });
    const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'L' }).modules;
    const cells = drawnCells();
    expect(cells).toHaveLength(size + 8);
    const inner = cells.slice(4, -4).map((row) => row.slice(4, -4));
    expect(inner.flat()).toEqual(Array.from(data, Number));
    const dark = (rows: number[][]) => rows.flat().filter(Boolean).length;
    expect(dark(cells)).toBe(dark(inner));
  });

  it.each([
    ['短い URL', 20, 5],
    ['よくある長さの URL', 60, 4],
    ['上限の長さの URL', 230, 3],
  ])('%s でも、1 マスが整数の px で 3px 以上になる', async (_, length, cell) => {
    await startOpenOnPhone({ url: new URL('https://example.com/'.padEnd(length, 'a')), load });
    const svg = document.querySelector('.lp-phone svg');
    const cells = Number(svg?.getAttribute('viewBox')?.split(' ')[2]);
    expect(Number(svg?.getAttribute('width'))).toBe(cells * cell);
  });

  it('QR コードの処理を待つ間に場所だけを取り、後から LP の部品（開始ボタン）を動かさない', async () => {
    let loaded = (_: unknown) => {};
    load.mockReturnValue(new Promise((resolve) => (loaded = resolve)));
    const done = startOpenOnPhone({ url: new URL(url), load });
    const reserved = card();
    // 開始ボタンが押せるようになるより前（同じ処理の中）に置く
    expect(reserved?.classList.contains('lp-phone-ready')).toBe(false);
    expect(reserved?.querySelector('.lp-phone-qr')?.children).toHaveLength(0);
    expect(reserved?.querySelectorAll('p')).toHaveLength(2);
    loaded({ default: QRCode });
    await done;
    expect(card()).toBe(reserved);
    expect(reserved?.classList.contains('lp-phone-ready')).toBe(true);
    expect(reserved?.querySelectorAll('.lp-phone-qr svg')).toHaveLength(1);
  });

  it('スマホ・タブレットでは出さず、QR コードの処理も読まない', async () => {
    setPointer(false);
    await startOpenOnPhone({ url: new URL(url), load });
    expect(card()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('スマホで開けない URL では出さず、QR コードの処理も読まない', async () => {
    await startOpenOnPhone({ url: new URL('http://localhost:3000/ar/p1/'), load });
    expect(card()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('何も渡さなければ、いま開いているページの URL で決める', async () => {
    vi.stubGlobal('location', { href: url });
    await startOpenOnPhone({ load });
    const { size } = QRCode.create(url, { errorCorrectionLevel: 'L' }).modules;
    expect(drawnCells()).toHaveLength(size + 8);
    expect(
      drawnCells()
        .slice(4, -4)
        .flatMap((row) => row.slice(4, -4)),
    ).toEqual(Array.from(QRCode.create(url, { errorCorrectionLevel: 'L' }).modules.data, Number));
    vi.unstubAllGlobals();
  });

  it('QR コードの処理を読めなければ、理由を残して見せない（開始ボタンが動かないよう、場所は残す）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = new TypeError('Failed to fetch dynamically imported module');
    load.mockRejectedValue(failed);
    await expect(startOpenOnPhone({ url: new URL(url), load })).resolves.toBeUndefined();
    expect(warn.mock.calls).toEqual([[failed]]);
    expect(card()?.classList.contains('lp-phone-ready')).toBe(false);
    expect(card()?.querySelector('svg')).toBeNull();
  });

  it('QR コードを計算できなければ、理由を残して見せない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = new Error('The amount of data is too big');
    load.mockResolvedValue({
      default: {
        create: () => {
          throw failed;
        },
      },
    });
    await startOpenOnPhone({ url: new URL(url), load });
    expect(warn.mock.calls).toEqual([[failed]]);
    expect(card()?.classList.contains('lp-phone-ready')).toBe(false);
    expect(card()?.querySelector('svg')).toBeNull();
  });
});

describe('かざす画像を画面に出す（docs/specs/lp-target-on-pc.md）', () => {
  const url = new URL('https://example.com/ar/p1/');
  const target = './image-1.jpg';
  const open = () => document.querySelector<HTMLButtonElement>('.lp-phone button');
  const dialog = () => document.querySelector('dialog');
  const image = () => document.querySelector<HTMLImageElement>('dialog img');
  // jsdom の dialog には開閉の関数が無い
  beforeEach(() => {
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.open = true;
      },
      close(this: HTMLDialogElement) {
        this.open = false;
      },
    });
  });
  afterEach(() => {
    for (const name of ['showModal', 'close']) {
      Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
  });
  const show = async () => {
    await startOpenOnPhone({ url, load, target });
    open()?.click();
  };

  it('QR コードの枠に文とボタンを足し、押すまで画像を読まない（R2・R5）', async () => {
    await startOpenOnPhone({ url, load, target });
    const lines = Array.from(document.querySelectorAll('.lp-phone p'), (p) => p.textContent);
    expect(lines).toEqual([
      'スマホで体験できます',
      'スマホのカメラで QR コードを読み取ると、このページが開きます',
      'かざす画像が手元に無くても、この画面に出して試せます',
    ]);
    expect(open()?.textContent).toBe('かざす画像を出す');
    expect(open()?.type).toBe('button');
    expect(document.querySelector('img')).toBeNull();
  });

  it('かざす画像を渡さなければ、ボタンを足さない（R1）', async () => {
    await startOpenOnPhone({ url, load });
    expect(document.querySelectorAll('.lp-phone p')).toHaveLength(2);
    expect(open()).toBeNull();
    expect(dialog()).toBeNull();
  });

  it('QR コードを作れなければ、ボタンも見せない（枠ごと隠れたまま。R2）', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    load.mockRejectedValue(new TypeError('Failed to fetch'));
    await startOpenOnPhone({ url, load, target });
    expect(open()?.closest('.lp-phone')?.classList.contains('lp-phone-ready')).toBe(false);
  });

  it('押すと、画像・手順・同じ QR コード・「閉じる」のある画面を開く（R3）', async () => {
    await show();
    expect(dialog()?.open).toBe(true);
    expect(image()?.getAttribute('src')).toBe(target);
    expect(image()?.alt).toBe('かざす画像');
    const steps = Array.from(document.querySelectorAll('dialog li'), (li) => li.textContent);
    expect(steps).toEqual([
      'スマホのカメラで QR コードを読み取る',
      'スマホで AR を始めて、画像にかざす',
    ]);
    expect(document.querySelector('dialog .target-short')?.textContent).toBe(
      'スマホで AR を始めて、この画像にかざしてください',
    );
    expect(document.querySelector('dialog svg')?.outerHTML).toBe(
      document.querySelector('.lp-phone svg')?.outerHTML,
    );
    // 開始画面は体験が始まると消えるので、その外に置く
    expect(dialog()?.parentElement).toBe(document.body);
  });

  it('「閉じる」で閉じ、もう一度押すと同じ画面をまた開く（R4）', async () => {
    await show();
    const first = dialog();
    dialog()?.querySelector('button')?.click();
    expect(dialog()?.open ?? false).toBe(false);
    open()?.click();
    expect(document.querySelectorAll('dialog')).toHaveLength(1);
    expect(dialog()).toBe(first);
    expect(dialog()?.open).toBe(true);
  });

  it('画像を読めなければ理由を出し、開き直すと読み込み直す（R5）', async () => {
    await show();
    const trouble = document.querySelector('dialog [role="status"]');
    const failed = image();
    failed?.dispatchEvent(new Event('error'));
    expect(trouble?.textContent).toBe('画像を読み込めませんでした。閉じて、もう一度お試しください');
    expect(image()?.isConnected ?? false).toBe(false);
    dialog()?.querySelector('button')?.click();
    open()?.click();
    expect(trouble?.textContent).toBe('画像を読み込んでいます…');
    expect(image()).not.toBe(failed);
    expect(image()?.getAttribute('src')).toBe(target);
  });

  it('読み終わるまで「画像を読み込んでいます…」と出す（R5）', async () => {
    await show();
    const status = document.querySelector('dialog [role="status"]');
    expect(status?.textContent).toBe('画像を読み込んでいます…');
    image()?.dispatchEvent(new Event('load'));
    expect(status?.textContent).toBe('');
  });

  it('開き直した後に前の画像の失敗が届いても、いまの表示を変えない（R5）', async () => {
    await show();
    const old = image();
    dialog()?.querySelector('button')?.click();
    open()?.click();
    old?.dispatchEvent(new Event('error'));
    const status = document.querySelector('dialog [role="status"]');
    expect(status?.textContent).toBe('画像を読み込んでいます…');
    image()?.dispatchEvent(new Event('load'));
    old?.dispatchEvent(new Event('error'));
    expect(status?.textContent).toBe('');
  });

  it('Enter を押したままの繰り返しでは、開閉をくり返さない（R4）', async () => {
    await show();
    const press = (repeat: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true });
      dialog()?.querySelector('button')?.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([press(false), press(true)]).toEqual([false, true]);
  });

  it('QR コードを作れなければ、画像の画面を作らず、ボタンを押しても何も起きない（R2）', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    load.mockRejectedValue(new TypeError('Failed to fetch'));
    await show();
    expect(dialog()).toBeNull();
  });
});
