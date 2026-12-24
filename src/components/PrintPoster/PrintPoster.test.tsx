import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCards } from '../../lib/publish/printCards';
import { createPoster } from '../../lib/publish/printPoster';
import { PrintPoster } from './PrintPoster';

vi.mock('../../lib/publish/printPoster', () => ({ createPoster: vi.fn() }));
vi.mock('../../lib/publish/printCards', () => ({ createCards: vi.fn() }));

const PNG = 'data:image/png;base64,AA';
const CARDS_PNG = 'data:image/png;base64,BB';
const URL = 'https://example.com/ar/';
const MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const style = { title: 'みんなの宝探し', color: '#e52e2e', textColor: '#ffffff' };

beforeEach(() => {
  vi.mocked(createPoster).mockReset().mockReturnValue(PNG);
  vi.mocked(createCards).mockReset().mockReturnValue(CARDS_PNG);
});

function setup(url: string | null = URL) {
  const user = userEvent.setup();
  const { rerender } = render(<PrintPoster projectId="p1" url={url} style={style} />);
  return {
    user,
    update: (nextUrl: string | null, nextStyle = style) =>
      rerender(<PrintPoster projectId="p1" url={nextUrl} style={nextStyle} />),
    heading: () => screen.getByRole('textbox', { name: '見出し（40 文字まで）' }),
    message: () => screen.getByRole('textbox', { name: '案内の文（60 文字まで）' }),
    create: () => user.click(screen.getByRole('button', { name: 'ポスターを作る' })),
    createCards: () => user.click(screen.getByRole('button', { name: '配るカードを作る' })),
  };
}

describe('PrintPoster', () => {
  it('URL が無い間は欄を出さない', () => {
    setup(null);
    expect(screen.queryByRole('region', { name: 'ポスターと配るカード' })).toBeNull();
  });

  it('見出しはタイトル、案内の文は決まった文から始まり、ポスターを作って保存できる', async () => {
    const { heading, message, create } = setup();
    expect(heading()).toHaveValue('みんなの宝探し');
    expect(heading()).toHaveAttribute('maxlength', '40');
    expect(message()).toHaveValue(MESSAGE);
    expect(message()).toHaveAttribute('maxlength', '60');
    expect(screen.queryByRole('img')).toBeNull();
    await create();
    expect(createPoster).toHaveBeenCalledExactlyOnceWith({
      heading: 'みんなの宝探し',
      message: MESSAGE,
      url: URL,
      color: '#e52e2e',
      textColor: '#ffffff',
    });
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toHaveAttribute('src', PNG);
    const save = screen.getByRole('link', { name: 'ポスターを保存（PNG）' });
    expect(save).toHaveAttribute('href', PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-poster.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('入力した文を前後の空白を除いて使い、Enter でも作れる。変えると前のポスターを消す', async () => {
    const { user, heading, message } = setup();
    await user.clear(message());
    await user.clear(heading());
    await user.type(heading(), ' 秋祭り {Enter}');
    expect(createPoster).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ heading: '秋祭り', message: '' }),
    );
    expect(createCards).not.toHaveBeenCalled();
    expect(screen.getByRole('img')).toBeInTheDocument();
    await user.type(message(), 'あ');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('見出しが空なら作らずに理由を出し、直すと消える', async () => {
    const { user, heading, create } = setup();
    await user.clear(heading());
    await user.type(heading(), ' 　');
    await create();
    expect(createPoster).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    expect(heading()).toHaveAttribute('aria-invalid', 'true');
    expect(heading()).toHaveAccessibleDescription('見出しを入れてください');
    await user.type(heading(), '秋');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(heading()).toHaveAttribute('aria-invalid', 'false');
  });

  it('URL を直しても入れた文は残り、前の URL・前の色のポスターは出さない', async () => {
    const { user, heading, message, create, update } = setup();
    await user.clear(heading());
    await user.type(heading(), '秋祭り');
    await user.type(message(), '。');
    await create();
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
    update(null);
    update('https://example.com/new/');
    expect(heading()).toHaveValue('秋祭り！');
    expect(message()).toHaveValue(`${MESSAGE}。`);
    expect(screen.queryByRole('img')).toBeNull();
    await create();
    expect(screen.getByRole('img')).toBeInTheDocument();
    update('https://example.com/new/', { ...style, color: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
    update('https://example.com/new/', { ...style, textColor: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('見出しを直していなければ、タイトルが変わると見出しも変わる', () => {
    const { heading, update } = setup();
    update(URL, { ...style, title: '夏の宝探し' });
    expect(heading()).toHaveValue('夏の宝探し');
  });

  it('作れなかったら理由を出し、もう一度作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createPoster).mockImplementationOnce(() => {
      throw failure;
    });
    const { heading, create } = setup();
    await create();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'ポスターを作れませんでした。もう一度お試しください',
    );
    expect(heading()).toHaveAttribute('aria-invalid', 'false');
    expect(log).toHaveBeenCalledWith(failure);
    await create();
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('同じ文で配るカードを作って保存でき、先に作ったポスターも残る', async () => {
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    expect(createCards).toHaveBeenCalledExactlyOnceWith({
      heading: 'みんなの宝探し',
      message: MESSAGE,
      url: URL,
      color: '#e52e2e',
      textColor: '#ffffff',
    });
    expect(createPoster).toHaveBeenCalledOnce();
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toHaveAttribute('src', PNG);
    expect(screen.getByRole('img', { name: '配るカードを並べた紙の見本' })).toHaveAttribute(
      'src',
      CARDS_PNG,
    );
    const save = screen.getByRole('link', { name: '配るカードを保存（PNG）' });
    expect(save).toHaveAttribute('href', CARDS_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-cards.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして厚めの紙に印刷し、「＋」の印に合わせて切ってください。配る前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('文を変えるとカードも消え、見出しが空なら作らない', async () => {
    const { user, heading, createCards: cards } = setup();
    await cards();
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    await user.clear(heading());
    await cards();
    expect(createCards).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
  });

  it('URL・色が変わるとカードも消え、カードを先に作ってもポスターと両方出せる', async () => {
    const { create, createCards: cards, update } = setup();
    await cards();
    await create();
    expect(screen.getAllByRole('img')).toHaveLength(2);
    update('https://example.com/new/');
    expect(screen.queryByRole('img')).toBeNull();
    await cards();
    update('https://example.com/new/', { ...style, color: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('カードを作れなかったら理由を出し、先に作ったポスターは残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createCards).mockImplementationOnce(() => {
      throw failure;
    });
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '配るカードを作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    await cards();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });
});
