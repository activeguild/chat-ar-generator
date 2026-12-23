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
    await startOpenOnPhone(new URL(url), load);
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
    await startOpenOnPhone(new URL(url), load);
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
    await startOpenOnPhone(new URL('https://example.com/'.padEnd(length, 'a')), load);
    const svg = document.querySelector('.lp-phone svg');
    const cells = Number(svg?.getAttribute('viewBox')?.split(' ')[2]);
    expect(Number(svg?.getAttribute('width'))).toBe(cells * cell);
  });

  it('QR コードの処理を待つ間に場所だけを取り、後から LP の部品（開始ボタン）を動かさない', async () => {
    let loaded = (_: unknown) => {};
    load.mockReturnValue(new Promise((resolve) => (loaded = resolve)));
    const done = startOpenOnPhone(new URL(url), load);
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
    await startOpenOnPhone(new URL(url), load);
    expect(card()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('スマホで開けない URL では出さず、QR コードの処理も読まない', async () => {
    await startOpenOnPhone(new URL('http://localhost:3000/ar/p1/'), load);
    expect(card()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('何も渡さなければ、いま開いているページの URL で決める', async () => {
    vi.stubGlobal('location', { href: url });
    await startOpenOnPhone(undefined, load);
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
    await expect(startOpenOnPhone(new URL(url), load)).resolves.toBeUndefined();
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
    await startOpenOnPhone(new URL(url), load);
    expect(warn.mock.calls).toEqual([[failed]]);
    expect(card()?.classList.contains('lp-phone-ready')).toBe(false);
    expect(card()?.querySelector('svg')).toBeNull();
  });
});
