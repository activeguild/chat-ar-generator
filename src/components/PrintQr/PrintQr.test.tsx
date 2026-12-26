import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { createPoster, loadPicture, type PosterStyle } from '../../lib/publish/printPoster';
import { createPrintQr, type PrintQrImages } from '../../lib/publish/printQr';
import type { QrLogo } from '../../lib/publish/qrLogo';
import { PrintQr } from './PrintQr';

vi.mock('../../lib/publish/printQr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/publish/printQr')>()),
  createPrintQr: vi.fn(),
}));
vi.mock('../../lib/publish/printPoster', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/publish/printPoster')>()),
  createPoster: vi.fn(() => 'data:image/png;base64,PP'),
  loadPicture: vi.fn(),
}));

const images = { png: 'data:image/png;base64,AA', svg: 'data:image/svg+xml;charset=utf-8,B' };

beforeEach(() => {
  vi.mocked(createPrintQr).mockReset().mockResolvedValue(images);
});

async function open() {
  const user = userEvent.setup();
  render(<PrintQr projectId="p1" />);
  await user.click(screen.getByText('印刷用の QR コードを作る'));
  return { user, input: screen.getByRole('textbox', { name: '置いた先の URL' }) };
}

/** 結果を後から届ける createPrintQr */
function deferred() {
  let settle = (_images: PrintQrImages) => {};
  let fail = (_error: Error) => {};
  vi.mocked(createPrintQr).mockReturnValueOnce(
    new Promise((resolve, reject) => {
      settle = resolve;
      fail = reject;
    }),
  );
  return { settle, fail };
}

const LOCAL_ONLY =
  '同じネットワークの中でしか開けない URL のようです。お客さんのスマホで開けるか確かめてください';

describe('PrintQr', () => {
  it('見出しの文字の前にアイコンを添える', async () => {
    await open();
    expect(iconOf(screen.getByText('印刷用の QR コードを作る'))).toBe('printer');
  });

  it('最初は閉じていて、開くと説明と入力欄がある', async () => {
    const user = userEvent.setup();
    render(<PrintQr projectId="p1" />);
    const details = document.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    expect(details).toHaveAttribute('open');
    expect(
      screen.getByText(
        'ZIP の中身を置いた先の URL を入れてください。ポスターやチラシに載せる QR コードを作ります',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('Enter で作り、絵・開く URL・確かめる案内・2 つの保存を出す', async () => {
    const { user, input } = await open();
    await user.type(input, ' https://example.com/ar/{Enter}');
    expect(await screen.findByRole('img', { name: '印刷用の QR コード' })).toHaveAttribute(
      'src',
      images.png,
    );
    expect(createPrintQr).toHaveBeenCalledExactlyOnceWith('https://example.com/ar/', null);
    expect(screen.queryByRole('checkbox')).toBeNull();
    const link = screen.getByRole('link', { name: 'https://example.com/ar/' });
    expect(link).toHaveAttribute('href', 'https://example.com/ar/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(
      screen.getByText('印刷する前に、スマホで読み取って開けることを確かめてください'),
    ).toBeInTheDocument();
    const png = screen.getByRole('link', { name: 'PNG で保存' });
    expect(png).toHaveAttribute('href', images.png);
    expect(png).toHaveAttribute('download', 'ar-p1-qr.png');
    const svg = screen.getByRole('link', { name: 'SVG で保存' });
    expect(svg).toHaveAttribute('href', images.svg);
    expect(svg).toHaveAttribute('download', 'ar-p1-qr.svg');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('同じネットワークの中だけの URL は、作ったうえで注意を出す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://192.168.1.5:3001/ar/x/');
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(LOCAL_ONLY);
  });

  it('使えない URL は理由を出して作らず、入力を直すと消える', async () => {
    const { user, input } = await open();
    expect(input).toHaveAttribute('aria-invalid', 'false');
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(screen.getByRole('alert')).toHaveTextContent('https:// で始まる URL を入れてください');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('https:// で始まる URL を入れてください');
    expect(createPrintQr).not.toHaveBeenCalled();
    await user.type(input, 'h');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('入力を変えると、前の URL の QR コードと保存を消す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img');
    await user.type(input, 'a');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('作っている間に入力が変わったら、遅れて届いた結果も失敗も出さない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, input } = await open();
    const first = deferred();
    await user.type(input, 'https://example.com/{Enter}');
    await user.type(input, 'a');
    await act(async () => first.settle(images));
    expect(screen.queryByRole('img')).toBeNull();

    const second = deferred();
    await user.type(input, '{Enter}');
    await user.type(input, 'b');
    await act(async () => second.fail(new Error('遅い失敗')));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('作れなかったら理由を出し、もう一度作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createPrintQr).mockRejectedValueOnce(failure);
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'QR コードを作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ポスターの見た目を渡すと、QR コードを作った後にだけポスターの欄を出す', async () => {
    const user = userEvent.setup();
    const picture = { kind: 'scene', file: 'scene-beach-day.jpg' } as const;
    const poster = { title: '宝探し', color: '#e52e2e', textColor: '#ffffff', picture };
    render(<PrintQr projectId="p1" poster={poster} />);
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    expect(
      screen.queryByRole('region', { name: 'ポスター・カード・卓上 POP・SNS の画像' }),
    ).toBeNull();
    await user.type(
      screen.getByRole('textbox', { name: '置いた先の URL' }),
      'https://example.com/{Enter}',
    );
    expect(
      await screen.findByRole('region', { name: 'ポスター・カード・卓上 POP・SNS の画像' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '見出し（40 文字まで）' })).toHaveValue('宝探し');
  });
});

describe('ロゴを入れる（qr-logo.md）', () => {
  const CHECK = 'QR コードの真ん中にロゴを入れる';
  const LOGO_FAILED =
    'ロゴを読み込めませんでした。もう一度お試しください。チェックを外すと、ロゴの無い QR コードを作れます';
  const poster = {
    title: '宝探し',
    color: '#e52e2e',
    textColor: '#ffffff',
    picture: { kind: 'scene', file: 'scene-beach-day.jpg' },
    logo: 'image-1.png',
  } as const;
  const image = new Image();
  const logo: QrLogo = { file: 'image-1.png', image, ground: '#ffffff' };
  const GROUND = 'ロゴの下に開始ボタンの色を敷く（白いロゴ向け）';

  beforeEach(() => {
    vi.mocked(loadPicture).mockReset().mockResolvedValue(image);
    vi.mocked(createPoster).mockClear();
  });

  async function openWithLogo(style: PosterStyle = poster) {
    const user = userEvent.setup();
    const { rerender } = render(<PrintQr projectId="p1" poster={style} />);
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    return {
      user,
      input: screen.getByRole('textbox', { name: '置いた先の URL' }),
      check: screen.getByRole('checkbox', { name: CHECK }),
      update: (next: PosterStyle) => rerender(<PrintQr projectId="p1" poster={next} />),
    };
  }
  const qr = () => screen.queryByRole('img', { name: '印刷用の QR コード' });

  it('LP にロゴがあるときだけ、チェックの付いていない欄を出し、付けなければロゴを読まない', async () => {
    const { user, input, check } = await openWithLogo();
    expect(check).not.toBeChecked();
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    expect(loadPicture).not.toHaveBeenCalled();
    expect(createPrintQr).toHaveBeenCalledExactlyOnceWith('https://example.com/', null);
  });

  it('LP にロゴが無ければ、欄を出さない', async () => {
    const user = userEvent.setup();
    render(<PrintQr projectId="p1" poster={{ ...poster, logo: undefined }} />);
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'QR コードを作る' })).toBeInTheDocument();
  });

  it('チェックを付けると、LP のロゴを読んで QR コードに入れ、ポスターにも渡す', async () => {
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    expect(loadPicture).toHaveBeenCalledExactlyOnceWith('/ar/p1/image-1.png');
    expect(createPrintQr).toHaveBeenCalledExactlyOnceWith('https://example.com/', logo);
    await user.click(screen.getByRole('checkbox', { name: /背景の景色を入れる/ }));
    await user.click(screen.getByRole('button', { name: 'ポスターを作る' }));
    expect(createPoster).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ url: 'https://example.com/', qrLogo: logo }),
      null,
    );
  });

  it('ロゴの下に色を敷けて、変えると前の QR コードを消す。ロゴを入れない間は選べない', async () => {
    const { user, input, check } = await openWithLogo();
    const ground = screen.getByRole('checkbox', { name: GROUND });
    expect(ground).toBeDisabled();
    await user.click(check);
    expect(ground).not.toBeChecked();
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    await user.click(ground);
    expect(qr()).toBeNull();
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    expect(createPrintQr).toHaveBeenLastCalledWith('https://example.com/', {
      ...logo,
      ground: '#e52e2e',
    });
  });

  it('チェックを変えると QR コードとポスターの欄を消し、作り直すまで出さない', async () => {
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    await user.click(screen.getByRole('checkbox', { name: /背景の景色を入れる/ }));
    await user.click(screen.getByRole('button', { name: 'ポスターを作る' }));
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    await user.click(check);
    expect(qr()).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
    await user.click(check);
    expect(qr()).toBeNull();
  });

  it('書き出し直してロゴが変わったり無くなったりしたら、前の QR コードを消す', async () => {
    const { user, input, check, update } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    update({ ...poster, title: '春の宝探し' });
    expect(qr()).toBeInTheDocument();
    update({ ...poster, logo: 'image-2.png' });
    expect(qr()).toBeNull();
    update({ ...poster, logo: undefined });
    expect(qr()).toBeNull();
  });

  it('下に敷いた開始ボタンの色が、書き出し直して変わったら、前の QR コードを消す', async () => {
    const { user, input, check, update } = await openWithLogo();
    await user.click(check);
    await user.click(screen.getByRole('checkbox', { name: GROUND }));
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img', { name: '印刷用の QR コード' });
    update({ ...poster, color: '#2e6be5' });
    expect(qr()).toBeNull();
  });

  it('ロゴを読む間はボタンを押せず、その間に URL を変えたら、できた物を出さない', async () => {
    let settle = (_image: HTMLImageElement) => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    expect(screen.getByRole('button', { name: 'QR コードを作っています…' })).toBeDisabled();
    await user.type(input, 'a');
    await act(async () => settle(image));
    expect(qr()).toBeNull();
    expect(screen.getByRole('button', { name: 'QR コードを作る' })).toBeEnabled();
  });

  it.each<[string, (tools: Awaited<ReturnType<typeof openWithLogo>>) => unknown]>([
    ['チェックを外した', ({ user, check }) => user.click(check)],
    ['書き出し直してロゴが変わった', ({ update }) => update({ ...poster, logo: 'image-2.png' })],
  ])('ロゴを読む間に%sら、できた物を出さない', async (_, change) => {
    let settle = (_image: HTMLImageElement) => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const tools = await openWithLogo();
    await tools.user.click(tools.check);
    await tools.user.type(tools.input, 'https://example.com/{Enter}');
    await change(tools);
    await act(async () => settle(image));
    expect(qr()).toBeNull();
    expect(screen.getByRole('button', { name: 'QR コードを作る' })).toBeEnabled();
  });

  it('ロゴを読めなくても、チェックを外せばロゴの無い QR コードを作れる', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(loadPicture).mockRejectedValueOnce(new Error('404'));
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('alert');
    await user.click(check);
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img', { name: '印刷用の QR コード' })).toBeInTheDocument();
    expect(createPrintQr).toHaveBeenLastCalledWith('https://example.com/', null);
  });

  it('ロゴを読めなかった後、書き出し直してロゴが無くなったら、チェックを外す案内を消す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(loadPicture).mockRejectedValueOnce(new Error('404'));
    const { user, input, check, update } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('alert');
    update({ ...poster, logo: undefined });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ロゴを読めなければ理由を出し、URL の誤りとは言わず、もう一度作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('404');
    vi.mocked(loadPicture).mockRejectedValueOnce(failure);
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(LOGO_FAILED);
    expect(log).toHaveBeenCalledWith(failure);
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(createPrintQr).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img', { name: '印刷用の QR コード' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ロゴは読めて QR コードを作れなかったときは、ロゴのせいにしない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createPrintQr).mockRejectedValueOnce(new Error('canvas'));
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'https://example.com/{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'QR コードを作れませんでした。もう一度お試しください',
    );
  });

  it('使えない URL のときは、ロゴを読まずに URL の誤りだけを出す', async () => {
    const { user, input, check } = await openWithLogo();
    await user.click(check);
    await user.type(input, 'http://example.com/{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('http:// の URL では');
    expect(loadPicture).not.toHaveBeenCalled();
  });
});
