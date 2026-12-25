import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { logoThemes } from '../../lib/ar360/logoThemes';
import { applyLpTheme, type LpTheme } from '../../lib/ar360/lpThemes';
import type { ImageColors } from '../../lib/images/imageColors';
import { readImageColors } from '../../lib/images/readImageColors';
import { LogoThemePicker } from './LogoThemePicker';

vi.mock('../../lib/images/readImageColors', () => ({ readImageColors: vi.fn() }));

const red: ImageColors = { main: [{ color: '#D7263D', share: 100 }] };
const fetchMock = vi.fn<typeof fetch>();
const names = () => screen.queryAllByRole('button').map((b) => b.textContent);
const show = (logo = '/ar/p1/image-2.png', onChange = vi.fn(), config = editConfig) =>
  render(<LogoThemePicker config={config} logo={logo} onChange={onChange} />);

beforeEach(() => {
  fetchMock.mockImplementation(async () => new Response('png'));
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(readImageColors).mockResolvedValue(red);
});
afterEach(() => vi.unstubAllGlobals());

describe('LogoThemePicker（docs/specs/editor-logo-colors.md）', () => {
  it('ロゴを読む間は知らせ、読み終わると配色を並べる', async () => {
    show();
    expect(screen.getByRole('status')).toHaveTextContent('ロゴの色を読み取っています');
    expect(names()).toEqual([]);
    expect(await screen.findByRole('button', { name: '白地' })).toBeInTheDocument();
    expect(names()).toEqual(['白地', '淡い色', '濃い色']);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/ar/p1/image-2.png');
    await expect(vi.mocked(readImageColors).mock.calls[0]?.[0].text()).resolves.toBe('png');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('押すと、その配色にした設定を渡す。いまの配色は選んだ見た目にする', async () => {
    const onChange = vi.fn();
    const { rerender } = show(undefined, onChange);
    await userEvent.click(await screen.findByRole('button', { name: '淡い色' }));
    const pale = logoThemes(red, editConfig.lp)?.[1] as LpTheme;
    const next = applyLpTheme(editConfig, pale);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(next);
    rerender(<LogoThemePicker config={next} logo="/ar/p1/image-2.png" onChange={onChange} />);
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('淡い色');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      '白地のロゴ',
      { main: [{ color: '#D7263D', share: 30 }], edge: '#FFFFFF' },
      ['白地'],
      'ロゴの背景を透明にすると、色の付いた背景も選べます',
    ],
    [
      '白黒のロゴ',
      { main: [{ color: '#000000', share: 100 }] },
      [],
      'このロゴは白・黒・灰色だけなので、色を合わせられません。下の「見た目のセット」から選んでください',
    ],
    [
      'どの背景にも溶けるロゴ',
      {
        main: [
          { color: '#FFFFFF', share: 45 },
          { color: '#000000', share: 45 },
          { color: '#D7263D', share: 10 },
        ],
      },
      [],
      'このロゴの色では、読みやすい組み合わせを作れません。下の「見た目のセット」から選んでください',
    ],
    ['読めない画像', null, [], 'ロゴの色を読み取れませんでした'],
  ])('%s では、出せる配色と、わけを出す', async (_, colors, buttons, text) => {
    vi.mocked(readImageColors).mockResolvedValue(colors);
    show();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(names()).toEqual(buttons);
  });

  it('取得が 404 なら、画像として読まずに、読み取れなかったと出してログに残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));
    show();
    expect(await screen.findByText('ロゴの色を読み取れませんでした')).toBeInTheDocument();
    expect(readImageColors).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(new Error('ロゴを読めません: /ar/p1/image-2.png（404）'));
  });

  it('15 秒たっても取得できなければ、読み取れなかったと出す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const slow = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(slow.signal);
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('時間切れ')));
        }),
    );
    show();
    expect(timeout).toHaveBeenCalledWith(15_000);
    slow.abort();
    expect(await screen.findByText('ロゴの色を読み取れませんでした')).toBeInTheDocument();
    expect(log).toHaveBeenCalledWith(new Error('時間切れ'));
  });

  it('ロゴを替えると、前の取得をやめて読み直し、前のロゴの配色を出さない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockImplementationOnce(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('中断')));
        }),
    );
    const { rerender } = show();
    rerender(<LogoThemePicker config={editConfig} logo="/ar/p1/image-3.png" onChange={vi.fn()} />);
    expect(await screen.findByRole('button', { name: '白地' })).toBeInTheDocument();
    vi.mocked(readImageColors).mockResolvedValue({ main: [{ color: '#1D4ED8', share: 100 }] });
    rerender(<LogoThemePicker config={editConfig} logo="/ar/p1/image-4.png" onChange={vi.fn()} />);
    expect(names()).toEqual([]);
    expect(await screen.findByRole('button', { name: '白地' })).toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
  });
});
