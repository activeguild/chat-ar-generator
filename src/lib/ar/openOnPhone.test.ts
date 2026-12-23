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

  it('300 文字の URL までは出し、301 文字からは出さない', () => {
    const url = (length: number) => new URL('https://example.com/'.padEnd(length, 'a'));
    expect(url(300).href).toHaveLength(300);
    expect([canOpenOnPhone(url(300)), canOpenOnPhone(url(301))]).toEqual([true, false]);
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
    // jsdom のページは http://localhost:3000/
    await startOpenOnPhone();
    expect(card()).toBeNull();
  });

  it('QR コードの処理を読めなければ、理由を残して何も出さない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = new TypeError('Failed to fetch dynamically imported module');
    load.mockRejectedValue(failed);
    await expect(startOpenOnPhone(new URL(url), load)).resolves.toBeUndefined();
    expect(warn.mock.calls).toEqual([[failed]]);
    expect(card()).toBeNull();
    expect(document.querySelector('.intro')?.children).toHaveLength(2);
  });
});
